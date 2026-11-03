# frozen_string_literal: true
require 'json'
require 'digest'
require 'base64'
require 'openssl'
require 'time'
require 'fileutils'
require 'sketchup.rb'

module ArmendiEditionDizajni3D
  # Offline PC-ID licensing. The private signing key is NEVER bundled in the RBZ.
  # A license code is valid only when its signed PC ID matches this computer.
  module LicenseManager
    FORMAT = 'ARMENDI_LICENSE_V1'.freeze
    LICENSE_FILE_NAME = 'license_v1.json'.freeze
    CLOCK_ROLLBACK_TOLERANCE_HOURS = 12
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
    ALLOWED_TYPES = %w[3D 1M 3M 12M 24M PERM].freeze

    def self.data_dir
      @data_dir ||= begin
        base = if Sketchup.platform == :platform_win
                 ENV['APPDATA'].to_s.strip
               else
                 File.join(Dir.home, '.armendi_library_studio')
               end
        base = File.join(Dir.home, 'AppData', 'Roaming') if base.empty?
        path = File.join(base, 'ArmendiLibraryStudio', 'License')
        FileUtils.mkdir_p(path)
        path
      end
    end

    def self.license_file
      File.join(data_dir, LICENSE_FILE_NAME)
    end

    def self.pc_id
      @pc_id ||= build_pc_id
    end

    def self.build_pc_id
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

    def self.windows_machine_guid
      out = `reg query "HKLM\\SOFTWARE\\Microsoft\\Cryptography" /v MachineGuid 2>NUL`
      out.to_s[/MachineGuid\s+REG_SZ\s+([^\r\n]+)/i, 1].to_s.strip
    rescue
      ''
    end

    def self.windows_system_uuid
      cmd = 'powershell -NoProfile -NonInteractive -Command "(Get-CimInstance Win32_ComputerSystemProduct).UUID"'
      `#{cmd} 2>NUL`.to_s.strip
    rescue
      ''
    end

    def self.b64url_decode(value)
      s = value.to_s.tr('-_', '+/')
      s += '=' * ((4 - s.length % 4) % 4)
      Base64.decode64(s)
    end

    def self.secure_eq(a, b)
      aa = a.to_s
      bb = b.to_s
      return false unless aa.bytesize == bb.bytesize
      result = 0
      aa.bytes.zip(bb.bytes) { |x, y| result |= x ^ y }
      result == 0
    end

    def self.parse_time(value)
      return nil if value.nil? || value.to_s.strip.empty?
      Time.parse(value.to_s).utc
    rescue
      nil
    end

    def self.verify_license_code(code)
      parts = code.to_s.strip.split('.')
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

    def self.read_record
      return nil unless File.exist?(license_file)
      JSON.parse(File.read(license_file, encoding: 'UTF-8'))
    rescue
      nil
    end

    def self.write_record(record)
      FileUtils.mkdir_p(data_dir)
      tmp = license_file + '.tmp'
      File.write(tmp, JSON.pretty_generate(record))
      FileUtils.mv(tmp, license_file, force: true)
      true
    end

    def self.current_status(update_clock: true)
      record = read_record
      return invalid_status('Nuk ka licencë aktive.') unless record && record['code']

      payload = verify_license_code(record['code'])
      unless secure_eq(payload['pc_id'].to_s.upcase, pc_id.upcase)
        return invalid_status('Kjo licencë është gjeneruar për një PC tjetër.')
      end

      type = payload['type'].to_s.upcase
      unless ALLOWED_TYPES.include?(type)
        return invalid_status('Tipi i licencës nuk njihet.')
      end

      now = Time.now.utc
      starts_at = parse_time(payload['started_at'])
      expires_at = parse_time(payload['expires_at'])
      if starts_at && now < starts_at
        return invalid_status("Licenca fillon më: #{starts_at.iso8601}", type: type)
      end
      if type != 'PERM' && expires_at.nil?
        return invalid_status('Licencës i mungon data e skadimit.', type: type)
      end
      if expires_at && now > expires_at
        return invalid_status('Licenca ka skaduar.', type: type, expiry: expires_at, expired: true)
      end

      last_seen = parse_time(record['last_seen_at'])
      tolerance = CLOCK_ROLLBACK_TOLERANCE_HOURS * 3600
      if last_seen && now < (last_seen - tolerance)
        return invalid_status('Ora/data e Windows është kthyer prapa. Rregullo datën dhe orën e PC-së.', type: type, expiry: expires_at)
      end

      if update_clock && (!last_seen || now > last_seen + 300)
        record['last_seen_at'] = now.iso8601
        write_record(record)
      end

      remaining = expires_at ? [((expires_at - now) / 86_400.0).ceil, 0].max : nil
      {
        valid: true,
        type: type,
        pc_id: pc_id,
        customer: payload['customer'].to_s,
        started_at: starts_at&.iso8601,
        expiry: expires_at&.iso8601,
        remaining: remaining,
        note: payload['note'].to_s
      }
    rescue => e
      invalid_status("Licenca nuk është valide: #{e.message}")
    end

    def self.invalid_status(message, type: 'NONE', expiry: nil, expired: false)
      { valid: false, expired: expired, type: type.to_s, expiry: expiry&.iso8601, pc_id: pc_id, error: message.to_s }
    end

    def self.activate_code(code)
      payload = verify_license_code(code.to_s.strip)
      raise 'Kodi i licencës është për një PC tjetër.' unless secure_eq(payload['pc_id'].to_s.upcase, pc_id.upcase)

      now = Time.now.utc
      starts_at = parse_time(payload['started_at'])
      expires_at = parse_time(payload['expires_at'])
      type = payload['type'].to_s.upcase
      raise 'Tipi i licencës nuk njihet.' unless ALLOWED_TYPES.include?(type)
      raise 'Licenca ende nuk ka filluar.' if starts_at && now < starts_at
      raise 'Licenca ka skaduar.' if expires_at && now > expires_at

      write_record({
        'code' => code.to_s.strip,
        'activated_at' => now.iso8601,
        'last_seen_at' => now.iso8601
      })
      current_status
    end

    def self.valid?
      current_status[:valid] == true
    end

    def self.status_text
      st = current_status
      lines = ["PC ID: #{pc_id}"]
      if st[:valid]
        lines << "Licenca: AKTIVE (#{st[:type]})"
        lines << "Klienti: #{st[:customer]}" unless st[:customer].to_s.empty?
        if st[:expiry]
          lines << "Skadon: #{st[:expiry]}"
          lines << "Ditë të mbetura: #{st[:remaining]}"
        else
          lines << 'Skadimi: PERMANENT'
        end
      else
        lines << 'Licenca: JO AKTIVE'
        lines << st[:error].to_s
      end
      lines.join("\n")
    rescue => e
      "PC ID: #{pc_id}\nGabim licence: #{e.message}"
    end

    def self.show_pc_id
      UI.messagebox("PC ID i këtij kompjuteri:\n\n#{pc_id}\n\nDërgoja këtë ID administratorit për gjenerimin e licencës offline.")
    end

    def self.activate_dialog
      labels = ['PC ID i këtij kompjuteri', 'Kodi i licencës offline']
      defaults = [pc_id, '']
      input = UI.inputbox(labels, defaults, 'ARMENDI LIBRARY STUDIO – Licenca Offline PC ID')
      return false unless input
      code = input[1].to_s.strip
      if code.empty?
        UI.messagebox("Nuk është futur kodi i licencës.\n\nPC ID: #{pc_id}")
        return false
      end
      result = activate_code(code)
      UI.messagebox("Licenca u aktivizua me sukses.\n\n#{status_text}")
      result[:valid] == true
    rescue => e
      UI.messagebox("Licenca nuk u aktivizua.\n\n#{e.message}\n\nPC ID: #{pc_id}")
      false
    end

    def self.activate_file_dialog
      path = UI.openpanel('Zgjidh licencën ARMENDI', '', 'ARMENDI License|*.ajlic;*.json;*.txt||')
      return false unless path && File.file?(path)
      text = File.read(path, encoding: 'UTF-8').to_s.strip
      code = begin
        parsed = JSON.parse(text)
        parsed.is_a?(Hash) ? parsed['code'].to_s : text
      rescue
        text
      end
      raise 'File-i i licencës nuk përmban kod.' if code.to_s.strip.empty?
      result = activate_code(code)
      UI.messagebox("Licenca u aktivizua me sukses.

#{status_text}")
      result[:valid] == true
    rescue => e
      UI.messagebox("Licenca nuk u aktivizua.

#{e.message}

PC ID: #{pc_id}")
      false
    end

    def self.ensure_active!(interactive: true)
      return true if valid?
      if interactive
        answer = UI.messagebox("Licenca offline për këtë PC nuk është aktive ose ka skaduar.\n\nPC ID: #{pc_id}\n\nShtyp OK për të futur kodin e licencës.", MB_OKCANCEL)
        activate_dialog if answer == IDOK
      end
      valid?
    end
  end
end
