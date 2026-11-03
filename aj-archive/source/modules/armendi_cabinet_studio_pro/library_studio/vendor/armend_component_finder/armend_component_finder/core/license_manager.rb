# frozen_string_literal: true
require 'json'
require 'digest'
require 'base64'
require 'openssl'
require 'time'
require 'fileutils'

module ArmendComponentFinder
  class LicenseManager
    FORMAT = 'ARMENDI_LICENSE_V1'.freeze
    CONTROL_FORMAT = 'ARMENDI_CONTROL_V1'.freeze
    LICENSE_FILE = 'license_v1.json'.freeze
    CONTROL_CACHE = 'license_control_cache.json'.freeze
    DEFAULT_GRACE_HOURS = 72
    LEGACY_PUBLIC_KEY_PEM = <<~PEM.freeze
      -----BEGIN PUBLIC KEY-----
      MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAwWZD+1OVCGuZdbOp9kAE
      WtpiF5liJS/gHcTtHlaPl8JM7nPoco0jXZ2t0i/bEBmuzUP018EFIBmcfYbmYHfl
      aqjjSVWijQFDhlkuE729ubFiFemNA3vhnZN9Ur9M5Pw6uF/UpAzVnx7Gfy7SRWpt
      ZK5bWhD9WX4SdPNMQxNS4Kp+j4KamFShfbU2R9TUGxcBc/XjDJg2Cuv2ycdgtB27
      kw1FScG4RApEvwurZMlXeCQcgOQ4Gp7soBltobY9ZCkCFYAMZ4DAHt3YPHJu8bOg
      yunDPzf9UqM8EP74sPHau7hHLN8xVMtVry5Za1ShajHAyG0z+ecn3XvRL3IBbsRp
      eQIDAQAB
      -----END PUBLIC KEY-----
    PEM
    PUBLIC_KEY_PEM = <<~PEM.freeze
      -----BEGIN PUBLIC KEY-----
      MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAnzBPcSqE7FHXH7h565xp
      TnMsLIGc+5RxC1grvbm8JaBgMXoEB8RrGkGkG6FuOeAton8eWA8hw26P310CEoKp
      6xe20RmI8DpZ+jY9icJsO2byN44/sBSuGQEEJoWB7Bfo4R02fV8e6gV6AnYC0YVS
      4Fli3xbDa7V85uq8iSlYl6I+2d/JYi7PNPjh2F/aUOIImtlAX7JB7o1kg74jVkDD
      3RfXJ9KbhvDyGwYKG8ecSeceDD5FQvaOnSXAbfp0oT+8dVnZ+dp4PaxbBLdl9/I9
      usSH+DVVPv2aAfCwngdB/pj4c6+DNGfo3Vbx/ufNy5HyW/LeprkcKpfk1Rz7d7dB
      LQIDAQAB
      -----END PUBLIC KEY-----
    PEM

    attr_reader :pc_id

    def initialize(path, settings: nil, update_manager: nil)
      @path = path
      @settings = settings
      @update_manager = update_manager
      FileUtils.mkdir_p(@path)
      @pc_id = build_pc_id
    end

    def check_license(refresh_remote: false)
      refresh_remote_control! if refresh_remote || remote_refresh_due?
      local = load_local_license
      control = load_control_cache
      remote_record = control_record_for_pc(control)
      return status_from_remote(remote_record, control) if remote_record
      return status_from_local(local, control) if local
      invalid_status('Nuk ka licencë aktive.', type: 'NONE')
    rescue => e
      invalid_status("Gabim licence: #{e.message}", type: 'ERROR')
    end

    def activate_license(code)
      payload = verify_license_code(code.to_s.strip)
      raise 'Kodi i licencës është për një PC tjetër.' unless secure_eq(payload['pc_id'].to_s, @pc_id)
      File.write(File.join(@path, LICENSE_FILE), JSON.pretty_generate({
        'code' => code.to_s.strip,
        'activated_at' => Time.now.utc.iso8601
      }))
      check_license(refresh_remote: false)
    rescue => e
      { valid: false, error: e.message, pc_id: @pc_id }
    end

    def refresh_remote_control!
      url = settings_hash['license_control_url'].to_s.strip
      return false if url.empty? || @update_manager.nil?
      text, meta = @update_manager.fetch_latest_text_from_drive_folder(
        url,
        /\AARMENDI_LICENSE_CONTROL(?:[_\-. ]v?[0-9A-Za-z_.-]+)?\.json\z/i
      )
      control = verify_control_document(text)
      cache = {
        'fetched_at' => Time.now.utc.iso8601,
        'source' => meta,
        'control' => control
      }
      File.write(File.join(@path, CONTROL_CACHE), JSON.pretty_generate(cache))
      @last_remote_error = nil
      true
    rescue => e
      @last_remote_error = e.message
      false
    end

    private

    def settings_hash
      @settings ? @settings.to_h : {}
    end

    def remote_refresh_due?
      url = settings_hash['license_control_url'].to_s.strip
      return false if url.empty? || @update_manager.nil?
      cache_path = File.join(@path, CONTROL_CACHE)
      return true unless File.exist?(cache_path)
      hours = [settings_hash.fetch('license_check_hours', 6).to_i, 1].max
      (Time.now - File.mtime(cache_path)) >= hours * 3600
    rescue
      true
    end

    def load_local_license
      f = File.join(@path, LICENSE_FILE)
      return nil unless File.exist?(f)
      data = JSON.parse(File.read(f, encoding: 'UTF-8'))
      verify_license_code(data['code'].to_s)
    rescue
      nil
    end

    def load_control_cache
      f = File.join(@path, CONTROL_CACHE)
      return nil unless File.exist?(f)
      data = JSON.parse(File.read(f, encoding: 'UTF-8'))
      control = data['control']
      return nil unless control.is_a?(Hash)
      control['_fetched_at'] = data['fetched_at']
      control
    rescue
      nil
    end

    def control_record_for_pc(control)
      return nil unless control.is_a?(Hash)
      Array(control['licenses']).find { |r| secure_eq(r['pc_id'].to_s, @pc_id) }
    end

    def status_from_remote(rec, control)
      enabled = rec['enabled'] != false
      return invalid_status('Licenca është çaktivizuar nga administratori.', type: rec['type'].to_s, remote: true) unless enabled
      expiry = parse_time(rec['expires_at'])
      if expiry && Time.now.utc > expiry
        return invalid_status('Licenca ka skaduar.', type: rec['type'].to_s, expiry: expiry, expired: true, remote: true)
      end
      fetched_at = parse_time(control && control['_fetched_at'])
      grace_hours = [settings_hash.fetch('license_offline_grace_hours', DEFAULT_GRACE_HOURS).to_i, 1].max
      stale = fetched_at && (Time.now.utc - fetched_at) > grace_hours * 3600
      if stale && settings_hash['license_control_url'].to_s.strip != ''
        return invalid_status("Kontrolli online i licencës ka kaluar grace period (#{grace_hours}h). Lidhe internetin dhe rifresko licencën.", type: rec['type'].to_s, expiry: expiry, remote: true)
      end
      valid_status(rec['type'], expiry, customer: rec['customer'], remote: true, note: rec['note'])
    end

    def status_from_local(payload, _control)
      expiry = parse_time(payload['expires_at'])
      if expiry && Time.now.utc > expiry
        return invalid_status('Licenca lokale ka skaduar.', type: payload['type'].to_s, expiry: expiry, expired: true)
      end
      valid_status(payload['type'], expiry, customer: payload['customer'], remote: false, note: payload['note'])
    end

    def valid_status(type, expiry, customer: nil, remote: false, note: nil)
      remaining = expiry ? [((expiry - Time.now.utc) / 86400.0).ceil, 0].max : nil
      {
        valid: true, expired: false, trial: false, type: type.to_s.upcase,
        expiry: expiry&.iso8601, remaining: remaining, pc_id: @pc_id,
        customer: customer.to_s, remote: remote, note: note.to_s,
        remote_error: @last_remote_error.to_s
      }
    end

    def invalid_status(message, type: 'NONE', expiry: nil, expired: false, remote: false)
      {
        valid: false, expired: expired, trial: false, type: type.to_s.upcase,
        expiry: expiry&.iso8601, remaining: 0, pc_id: @pc_id,
        remote: remote, error: message.to_s, remote_error: @last_remote_error.to_s
      }
    end

    def verify_license_code(code)
      parts = code.to_s.split('.')
      raise 'Format i kodit të licencës nuk është valid.' unless parts.length == 3 && parts[0] == 'AL1'
      raw = b64url_decode(parts[1])
      sig = b64url_decode(parts[2])
      ok = [PUBLIC_KEY_PEM, LEGACY_PUBLIC_KEY_PEM].any? do |pem|
        OpenSSL::PKey::RSA.new(pem).verify(OpenSSL::Digest::SHA256.new, sig, raw)
      rescue
        false
      end
      raise 'Nënshkrimi i licencës nuk është valid.' unless ok
      payload = JSON.parse(raw)
      raise 'Formati i licencës nuk njihet.' unless payload['format'] == FORMAT
      payload
    end

    def verify_control_document(text)
      outer = JSON.parse(text.to_s)
      raise 'Control file ka format të gabuar.' unless outer['format'] == CONTROL_FORMAT
      raw = b64url_decode(outer['payload'].to_s)
      sig = b64url_decode(outer['signature'].to_s)
      ok = [PUBLIC_KEY_PEM, LEGACY_PUBLIC_KEY_PEM].any? do |pem|
        OpenSSL::PKey::RSA.new(pem).verify(OpenSSL::Digest::SHA256.new, sig, raw)
      rescue
        false
      end
      raise 'Nënshkrimi i ARMENDI LICENSE CONTROL nuk është valid.' unless ok
      payload = JSON.parse(raw)
      raise 'Payload i control file nuk njihet.' unless payload['format'] == CONTROL_FORMAT
      payload
    end

    def b64url_decode(value)
      s = value.to_s.tr('-_', '+/')
      s += '=' * ((4 - s.length % 4) % 4)
      Base64.decode64(s)
    end

    def parse_time(value)
      return nil if value.nil? || value.to_s.strip.empty?
      Time.parse(value.to_s).utc
    rescue
      nil
    end

    def build_pc_id
      pieces = []
      if Sketchup.platform == :platform_win
        pieces << windows_machine_guid
        pieces << windows_system_uuid
      else
        pieces << ENV['HOSTNAME'].to_s
      end
      pieces << ENV['PROCESSOR_IDENTIFIER'].to_s
      seed = pieces.map(&:to_s).map(&:strip).reject(&:empty?).join('|')
      seed = [ENV['COMPUTERNAME'], ENV['USERNAME'], RUBY_PLATFORM].join('|') if seed.empty?
      digest = Digest::SHA256.hexdigest("ARMENDI-STUDIO-PC-V1|#{seed}").upcase
      "ARM-#{digest[0,4]}-#{digest[4,4]}-#{digest[8,4]}-#{digest[12,4]}-#{digest[16,4]}"
    end

    def windows_machine_guid
      out = `reg query "HKLM\\SOFTWARE\\Microsoft\\Cryptography" /v MachineGuid 2>NUL`
      out.to_s[/MachineGuid\s+REG_SZ\s+([^\r\n]+)/i, 1].to_s.strip
    rescue
      ''
    end

    def windows_system_uuid
      cmd = 'powershell -NoProfile -NonInteractive -Command "(Get-CimInstance Win32_ComputerSystemProduct).UUID"'
      `#{cmd} 2>NUL`.to_s.strip
    rescue
      ''
    end

    def secure_eq(a, b)
      aa = a.to_s
      bb = b.to_s
      return false unless aa.bytesize == bb.bytesize
      result = 0
      aa.bytes.zip(bb.bytes) { |x, y| result |= x ^ y }
      result == 0
    end
  end
end
