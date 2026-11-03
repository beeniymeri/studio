# frozen_string_literal: true
require 'sketchup.rb'
require 'json'
require 'fileutils'
require 'securerandom'
require 'cgi'
require 'date'
require 'time'

module ArmendiJetishi
  module ProjectOfferPro
    PLUGIN_ID = 'armendi_project_offer_pro'
    PLUGIN_NAME = 'ARMENDI PROJECT & OFFER PRO'
    VERSION = '0.7.0'
    ROOT = File.dirname(__FILE__)

    class << self
      def data_dir
        base = if Sketchup.platform == :platform_win && ENV['APPDATA'] && !ENV['APPDATA'].empty?
                 ENV['APPDATA']
               else
                 File.join(Dir.home, '.local', 'share')
               end
        path = File.join(base, 'ArmendiOfferPro')
        FileUtils.mkdir_p(path)
        %w[media media/designs media/products media/logos media/projects prints backups].each { |p| FileUtils.mkdir_p(File.join(path, p)) }
        path
      end

      def db_path
        File.join(data_dir, 'database.json')
      end

      def default_db
        {
          'settings' => {
            'company_name' => 'Kompania ime',
            'address' => '',
            'phone' => '',
            'email' => '',
            'currency' => '€',
            'logo_path' => ''
          },
          'clients' => [],
          'products' => [],
          'offers' => [],
          'payments' => [],
          'projects' => []
        }
      end

      def load_db
        base = default_db
        merged = if File.exist?(db_path)
                   parsed = JSON.parse(File.read(db_path, encoding: 'UTF-8'))
                   base.merge(parsed) { |_k, old, newv| old.is_a?(Hash) && newv.is_a?(Hash) ? old.merge(newv) : newv }
                 else
                   base
                 end
        merged['projects'] ||= []
        if migrate_legacy_projects!(merged)
          save_db(merged)
        end
        merged
      rescue => e
        warn "#{PLUGIN_NAME}: database read error: #{e.message}"
        default_db
      end

      def legacy_project_db_path
        base = ENV['APPDATA']
        base = File.expand_path('~') if base.to_s.empty?
        File.join(base, 'ArmendJetishi', 'AJ_Project_Offer_Manager_PRO', 'database.json')
      end

      def migrate_legacy_projects!(db)
        path = legacy_project_db_path
        return false unless File.exist?(path)
        legacy = JSON.parse(File.read(path, encoding: 'UTF-8'))
        old_projects = Array(legacy['projects'])
        return false if old_projects.empty?
        db['projects'] ||= []
        db['clients'] ||= []
        changed = false
        old_projects.each do |lp|
          legacy_code = lp['project_id'].to_s
          skp = lp['skp_path'].to_s
          exists = db['projects'].any? do |p|
            (!legacy_code.empty? && (p['project_code'].to_s == legacy_code || p['legacy_project_id'].to_s == legacy_code)) ||
              (!skp.empty? && same_path?(p['skp_path'], skp))
          end
          next if exists

          client_id = ''
          client_name = lp['client_name'].to_s.strip
          unless client_name.empty?
            client = db['clients'].find { |c| c['name'].to_s.strip.downcase == client_name.downcase }
            unless client
              client = {
                'id' => SecureRandom.uuid,
                'name' => client_name,
                'company' => '',
                'phone' => lp['phone'].to_s,
                'email' => '',
                'address' => lp['location'].to_s,
                'notes' => 'Importuar nga AJ Project & Offer Manager',
                'created_at' => Time.now.iso8601
              }
              db['clients'] << client
            end
            client_id = client['id'].to_s
          end

          id = SecureRandom.uuid
          preview = lp['preview_path'].to_s
          if !preview.empty? && File.exist?(preview)
            begin
              target = File.join(data_dir, 'media', 'projects', "#{id}_preview.png")
              FileUtils.cp(preview, target)
              preview = target
            rescue
              # Mbaje path-in e vjetër nëse kopjimi dështon.
            end
          end
          db['projects'] << {
            'id' => id,
            'legacy_project_id' => legacy_code,
            'project_code' => legacy_code.empty? ? next_project_code(db) : legacy_code,
            'name' => lp['project_name'].to_s.strip.empty? ? 'Projekt' : lp['project_name'].to_s,
            'client_id' => client_id,
            'location' => lp['location'].to_s,
            'status' => lp['status'].to_s.empty? ? 'Në punë' : lp['status'].to_s,
            'notes' => lp['notes'].to_s,
            'skp_path' => skp,
            'preview_path' => preview,
            'created_at' => lp['created_at'].to_s.empty? ? Time.now.iso8601 : lp['created_at'].to_s,
            'updated_at' => lp['updated_at'].to_s.empty? ? Time.now.iso8601 : lp['updated_at'].to_s
          }
          changed = true
        end
        changed
      rescue => e
        warn "#{PLUGIN_NAME}: legacy project migration error: #{e.message}"
        false
      end

      def save_db(db)
        tmp = db_path + '.tmp'
        if File.exist?(db_path)
          backup = File.join(data_dir, 'backups', "database_#{Time.now.strftime('%Y%m%d')}.json")
          FileUtils.cp(db_path, backup) unless File.exist?(backup)
        end
        File.write(tmp, JSON.pretty_generate(db), mode: 'w', encoding: 'UTF-8')
        FileUtils.mv(tmp, db_path)
        true
      rescue => e
        UI.messagebox("Gabim gjatë ruajtjes së databazës:\n#{e.message}")
        false
      end

      def open_dialog
        if @dialog && @dialog.visible?
          @dialog.bring_to_front
          push_state
          return
        end

        @dialog = UI::HtmlDialog.new(
          dialog_title: PLUGIN_NAME,
          preferences_key: 'ArmendiJetishi_ProjectOfferPro_Main_v070',
          scrollable: true,
          resizable: true,
          width: 1380,
          height: 820,
          min_width: 1050,
          min_height: 620,
          style: UI::HtmlDialog::STYLE_DIALOG
        )
        @dialog.set_file(File.join(ROOT, 'ui', 'index.html'))
        register_callbacks(@dialog)
        @dialog.set_on_closed { @dialog = nil }
        @dialog.show
      end

      def register_callbacks(dialog)
        dialog.add_action_callback('ready') { |_ctx| push_state }

        dialog.add_action_callback('get_state') { |_ctx| push_state }

        dialog.add_action_callback('save_client') do |_ctx, payload|
          data = parse_payload(payload)
          db = load_db
          data['id'] = data['id'].to_s.empty? ? SecureRandom.uuid : data['id']
          data['created_at'] ||= Time.now.iso8601
          upsert(db['clients'], data)
          save_db(db)
          push_state('Klienti u ruajt me sukses.')
        end

        dialog.add_action_callback('delete_client') do |_ctx, id|
          db = load_db
          db['clients'].reject! { |x| x['id'] == id }
          save_db(db)
          push_state('Klienti u fshi.')
        end

        dialog.add_action_callback('save_product') do |_ctx, payload|
          data = parse_payload(payload)
          db = load_db
          data['id'] = data['id'].to_s.empty? ? SecureRandom.uuid : data['id']
          data['price'] = number(data['price'])
          data['created_at'] ||= Time.now.iso8601
          upsert(db['products'], data)
          save_db(db)
          push_state('Produkti u ruajt me sukses.')
        end

        dialog.add_action_callback('delete_product') do |_ctx, id|
          db = load_db
          db['products'].reject! { |x| x['id'] == id }
          save_db(db)
          push_state('Produkti u fshi.')
        end

        dialog.add_action_callback('pick_product_image') do |_ctx, product_id|
          path = UI.openpanel('Zgjidh foton e produktit', '', 'Images|*.png;*.jpg;*.jpeg;*.webp||')
          next unless path
          stored = copy_media(path, 'products', product_id.to_s.empty? ? SecureRandom.uuid : product_id)
          execute_js("window.AOP && AOP.onProductImage(#{json(stored)})")
        end

        dialog.add_action_callback('pick_logo') do |_ctx|
          path = UI.openpanel('Zgjidh logon', '', 'Images|*.png;*.jpg;*.jpeg;*.webp||')
          next unless path
          stored = copy_media(path, 'logos', 'company_logo')
          execute_js("window.AOP && AOP.onLogoPicked(#{json(stored)})")
        end

        dialog.add_action_callback('capture_design') do |_ctx|
          begin
            model = Sketchup.active_model
            view = model.active_view
            path = File.join(data_dir, 'media', 'designs', "design_#{Time.now.strftime('%Y%m%d_%H%M%S')}_#{SecureRandom.hex(3)}.png")
            view.refresh
            ok = view.write_image(path, 1800, 1200, true, 0.92)
            raise 'SketchUp nuk arriti ta ruajë pamjen.' unless ok && File.exist?(path)
            execute_js("window.AOP && AOP.onDesignCaptured(#{json(path)})")
          rescue => e
            execute_js("window.AOP && AOP.notify(#{json("Gabim në marrjen e dizajnit: #{e.message}")}, 'error')")
          end
        end

        dialog.add_action_callback('save_offer') do |_ctx, payload|
          data = normalize_offer(parse_payload(payload))
          db = load_db
          data['id'] = data['id'].to_s.empty? ? SecureRandom.uuid : data['id']
          data['number'] = next_offer_number(db) if data['number'].to_s.strip.empty?
          data['created_at'] ||= Time.now.iso8601
          data['updated_at'] = Time.now.iso8601
          upsert(db['offers'], data)
          save_db(db)
          push_state("Oferta #{data['number']} u ruajt.", { 'saved_offer_id' => data['id'] })
        end

        dialog.add_action_callback('duplicate_offer') do |_ctx, id|
          db = load_db
          source = db['offers'].find { |o| o['id'] == id }
          next unless source
          copy = Marshal.load(Marshal.dump(source))
          copy['id'] = SecureRandom.uuid
          copy['number'] = next_offer_number(db)
          copy['status'] = 'Draft'
          copy['created_at'] = Time.now.iso8601
          copy['updated_at'] = Time.now.iso8601
          db['offers'] << copy
          save_db(db)
          push_state("Oferta u duplikua si #{copy['number']}.")
        end

        dialog.add_action_callback('delete_offer') do |_ctx, id|
          db = load_db
          db['offers'].reject! { |o| o['id'] == id }
          save_db(db)
          push_state('Oferta u fshi.')
        end

        dialog.add_action_callback('print_offer') do |_ctx, payload|
          offer = normalize_offer(parse_payload(payload))
          db = load_db
          offer['number'] = next_offer_number(db) if offer['number'].to_s.strip.empty?
          path = build_print_html(offer, db)
          UI.openURL(file_url(path))
        end

        dialog.add_action_callback('save_payment') do |_ctx, payload|
          pmt = parse_payload(payload)
          db = load_db
          pmt['id'] = pmt['id'].to_s.empty? ? SecureRandom.uuid : pmt['id']
          pmt['number'] = next_payment_number(db) if pmt['number'].to_s.strip.empty?
          pmt['amount'] = number(pmt['amount'])
          pmt['date'] = Date.today.to_s if pmt['date'].to_s.empty?
          pmt['created_at'] ||= Time.now.iso8601
          pmt['updated_at'] = Time.now.iso8601
          upsert(db['payments'], pmt)
          save_db(db)
          push_state("Fletëpagesa #{pmt['number']} u regjistrua.", { 'saved_payment_id' => pmt['id'] })
        end

        dialog.add_action_callback('print_client_card') do |_ctx, client_id|
          db = load_db
          path = build_client_card_html(client_id.to_s, db)
          if path
            UI.openURL(file_url(path))
          else
            execute_js("window.AOP && AOP.notify(#{json('Klienti nuk u gjet.')}, 'error')")
          end
        end

        dialog.add_action_callback('print_payment') do |_ctx, payment_id|
          db = load_db
          path = build_payment_html(payment_id.to_s, db)
          if path
            UI.openURL(file_url(path))
          else
            execute_js("window.AOP && AOP.notify(#{json('Fletëpagesa nuk u gjet.')}, 'error')")
          end
        end

        dialog.add_action_callback('delete_payment') do |_ctx, payment_id|
          db = load_db
          db['payments'].reject! { |p| p['id'] == payment_id }
          save_db(db)
          push_state('Pagesa u fshi.')
        end

        dialog.add_action_callback('quick_save_current_project') do |_ctx|
          project = quick_save_current_project
          push_state(project ? "Projekti #{project['project_code']} u ruajt / përditësua." : nil,
                     project ? { 'saved_project_id' => project['id'] } : {})
        end

        dialog.add_action_callback('save_project') do |_ctx, payload|
          data = parse_payload(payload)
          project = save_project_record(data, false)
          push_state(project ? "Projekti #{project['project_code']} u ruajt." : nil, project ? { 'saved_project_id' => project['id'] } : {})
        end

        dialog.add_action_callback('save_project_as') do |_ctx, payload|
          data = parse_payload(payload)
          project = save_project_record(data, true)
          push_state(project ? "Projekti i ri #{project['project_code']} u ruajt." : nil, project ? { 'saved_project_id' => project['id'] } : {})
        end

        dialog.add_action_callback('open_project') do |_ctx, id|
          db = load_db
          project = Array(db['projects']).find { |p| p['id'] == id.to_s }
          if !project
            execute_js("window.AOP && AOP.notify(#{json('Projekti nuk u gjet.')}, 'error')")
          elsif project['skp_path'].to_s.empty? || !File.exist?(project['skp_path'])
            execute_js("window.AOP && AOP.notify(#{json('Fajlli SKP nuk u gjet në disk.')}, 'error')")
          else
            Sketchup.open_file(project['skp_path'])
          end
        end

        dialog.add_action_callback('duplicate_project') do |_ctx, id|
          duplicate_project(id.to_s)
        end

        dialog.add_action_callback('remove_project') do |_ctx, id|
          db = load_db
          db['projects'] = Array(db['projects']).reject { |p| p['id'] == id.to_s }
          save_db(db)
          push_state('Projekti u hoq nga databaza. Fajlli SKP nuk u fshi.')
        end

        dialog.add_action_callback('refresh_project_preview') do |_ctx, id|
          db = load_db
          project = Array(db['projects']).find { |p| p['id'] == id.to_s }
          if project && same_path?(project['skp_path'], Sketchup.active_model.path)
            project['preview_path'] = capture_project_preview(project['id']) || project['preview_path']
            project['updated_at'] = Time.now.iso8601
            save_db(db)
            push_state('Preview i projektit u përditësua.', { 'saved_project_id' => project['id'] })
          else
            execute_js("window.AOP && AOP.notify(#{json('Hape projektin në SketchUp para se ta rifreskosh preview-n.')}, 'error')")
          end
        end

        dialog.add_action_callback('save_settings') do |_ctx, payload|
          settings = parse_payload(payload)
          db = load_db
          db['settings'] = db['settings'].merge(settings)
          save_db(db)
          push_state('Cilësimet u ruajtën.')
        end

        dialog.add_action_callback('open_data_folder') do |_ctx|
          UI.openURL(file_url(data_dir))
        end
      end

      def parse_payload(payload)
        payload.is_a?(String) ? JSON.parse(payload) : payload
      rescue
        {}
      end

      def push_state(message = nil, extra = {})
        return unless @dialog
        db = load_db
        state = db.merge(
          'next_offer_number' => next_offer_number(db),
          'next_payment_number' => next_payment_number(db),
          'next_project_code' => next_project_code(db),
          'today' => Date.today.to_s,
          'current_model_path' => Sketchup.active_model.path.to_s,
          'current_model_title' => Sketchup.active_model.title.to_s,
          'current_project_id' => current_project_id,
          'message' => message
        ).merge(extra)
        execute_js("window.AOP && AOP.receiveState(#{json(state)})")
      end

      def execute_js(script)
        @dialog.execute_script(script) if @dialog
      rescue => e
        warn "#{PLUGIN_NAME}: JS error #{e.message}"
      end

      def upsert(array, data)
        idx = array.index { |x| x['id'] == data['id'] }
        idx ? array[idx] = data : array << data
      end

      def number(v)
        s = v.to_s.strip.tr(',', '.')
        Float(s)
      rescue
        0.0
      end

      def safe_filename(text)
        t = text.to_s.strip
        t = 'Projekt' if t.empty?
        t.gsub(/[\\\/:*?"<>|]/, '_').gsub(/\s+/, ' ')[0, 100]
      end

      def same_path?(a, b)
        return false if a.to_s.empty? || b.to_s.empty?
        File.expand_path(a.to_s).tr('\\', '/').downcase == File.expand_path(b.to_s).tr('\\', '/').downcase
      rescue
        a.to_s == b.to_s
      end

      def next_project_code(db)
        year = Time.now.year
        nums = Array(db['projects']).map { |p| p['project_code'].to_s[/PRJ-#{year}-(\d+)/, 1].to_i }
        "PRJ-#{year}-#{format('%05d', nums.max.to_i + 1)}"
      end

      def capture_project_preview(project_id)
        view = Sketchup.active_model.active_view
        path = File.join(data_dir, 'media', 'projects', "#{project_id}_preview.png")
        view.refresh
        ok = view.write_image(path, 1200, 760, true, 0.92)
        ok && File.exist?(path) ? path : nil
      rescue => e
        warn "#{PLUGIN_NAME}: preview error #{e.message}"
        nil
      end

      def current_project_id
        path = Sketchup.active_model.path.to_s
        return '' if path.empty?
        db = load_db
        p = Array(db['projects']).find { |x| same_path?(x['skp_path'], path) }
        p ? p['id'].to_s : ''
      rescue
        ''
      end

      def quick_save_current_project
        model = Sketchup.active_model
        raise 'Nuk ka model aktiv në SketchUp.' unless model
        db = load_db
        path = model.path.to_s
        existing = path.empty? ? nil : Array(db['projects']).find { |p| same_path?(p['skp_path'], path) }
        name = if existing && !existing['name'].to_s.strip.empty?
                 existing['name']
               elsif !model.title.to_s.strip.empty?
                 model.title.to_s
               elsif !path.empty?
                 File.basename(path, '.skp')
               else
                 'Projekt i ri'
               end
        payload = {
          'id' => existing ? existing['id'].to_s : '',
          'name' => name,
          'client_id' => existing ? existing['client_id'].to_s : '',
          'location' => existing ? existing['location'].to_s : '',
          'status' => existing ? existing['status'].to_s : 'Në punë',
          'notes' => existing ? existing['notes'].to_s : '',
          'skp_path' => existing ? existing['skp_path'].to_s : path
        }
        save_project_record(payload, false)
      end

      def save_project_record(data, force_save_as = false)
        db = load_db
        db['projects'] ||= []
        existing = db['projects'].find { |p| p['id'] == data['id'].to_s } unless data['id'].to_s.empty?
        model = Sketchup.active_model
        path = model.path.to_s

        if force_save_as || (path.empty? && (!existing || existing['skp_path'].to_s.empty?))
          start_dir = existing && !existing['skp_path'].to_s.empty? ? File.dirname(existing['skp_path']) : Dir.home
          base_name = safe_filename(data['name'].to_s.empty? ? model.title : data['name']) + '.skp'
          chosen = UI.savepanel('Ruaj projektin SketchUp', start_dir, base_name)
          return nil unless chosen
          chosen += '.skp' if File.extname(chosen).empty?
          ok = model.save(chosen)
          raise 'SketchUp nuk arriti ta ruajë modelin.' unless ok
          path = model.path.to_s.empty? ? chosen : model.path.to_s
        elsif !path.empty?
          model.save
        end

        now = Time.now.iso8601
        project = existing ? existing.dup : {}
        if force_save_as || project.empty?
          project['id'] = SecureRandom.uuid
          project['project_code'] = next_project_code(db)
          project['created_at'] = now
        end
        project['name'] = data['name'].to_s.strip.empty? ? (model.title.to_s.empty? ? File.basename(path.to_s, '.skp') : model.title.to_s) : data['name'].to_s.strip
        project['client_id'] = data['client_id'].to_s
        project['location'] = data['location'].to_s
        project['status'] = data['status'].to_s.empty? ? 'Në punë' : data['status'].to_s
        project['notes'] = data['notes'].to_s
        # Mos e lidh projektin gabimisht me një model tjetër vetëm nga editimi i metadata-s.
        if existing && !existing['skp_path'].to_s.empty? && !path.empty? && !same_path?(existing['skp_path'], path) && !force_save_as
          project['skp_path'] = existing['skp_path']
        else
          project['skp_path'] = path.empty? ? data['skp_path'].to_s : path
        end
        project['updated_at'] = now
        if same_path?(project['skp_path'], model.path)
          project['preview_path'] = capture_project_preview(project['id']) || project['preview_path'].to_s
        end
        upsert(db['projects'], project)
        save_db(db)
        project
      rescue => e
        execute_js("window.AOP && AOP.notify(#{json("Gabim gjatë ruajtjes së projektit: #{e.message}")}, 'error')")
        nil
      end

      def duplicate_project(id)
        db = load_db
        source = Array(db['projects']).find { |p| p['id'] == id }
        return execute_js("window.AOP && AOP.notify(#{json('Projekti nuk u gjet.')}, 'error')") unless source
        src = source['skp_path'].to_s
        return execute_js("window.AOP && AOP.notify(#{json('Fajlli SKP nuk u gjet në disk.')}, 'error')") if src.empty? || !File.exist?(src)
        dir = File.dirname(src)
        ext = File.extname(src)
        base = File.basename(src, ext)
        n = 1
        begin
          target = File.join(dir, "#{base}_COPY#{n}#{ext}")
          n += 1
        end while File.exist?(target)
        FileUtils.cp(src, target)
        copy = Marshal.load(Marshal.dump(source))
        copy['id'] = SecureRandom.uuid
        copy['project_code'] = next_project_code(db)
        copy['name'] = "#{source['name']} - Kopje"
        copy['skp_path'] = target
        copy['preview_path'] = ''
        copy['created_at'] = Time.now.iso8601
        copy['updated_at'] = copy['created_at']
        db['projects'] << copy
        save_db(db)
        push_state("Projekti u duplikua si #{copy['project_code']}.", { 'saved_project_id' => copy['id'] })
      rescue => e
        execute_js("window.AOP && AOP.notify(#{json("Gabim gjatë duplikimit: #{e.message}")}, 'error')")
      end

      def sync_saved_model(model)
        path = model.path.to_s
        return if path.empty?
        db = load_db
        project = Array(db['projects']).find { |p| same_path?(p['skp_path'], path) }
        return unless project
        project['updated_at'] = Time.now.iso8601
        project['preview_path'] = capture_project_preview(project['id']) || project['preview_path'].to_s
        save_db(db)
        push_state('Projekti u sinkronizua pas Save.', { 'saved_project_id' => project['id'] }) if @dialog
      rescue => e
        warn "#{PLUGIN_NAME}: save sync error #{e.message}"
      end

      def normalize_offer(data)
        data['items'] = Array(data['items']).map do |item|
          qty = number(item['qty'])
          price = number(item['price'])
          discount = [[number(item['discount']), 0].max, 100].min
          line_gross = qty * price
          line_total = line_gross * (1.0 - discount / 100.0)
          item.merge('qty' => qty, 'price' => price, 'discount' => discount, 'line_total' => line_total.round(2))
        end
        subtotal = data['items'].sum { |i| number(i['line_total']) }
        global_discount = [[number(data['global_discount']), 0].max, 100].min
        discounted = subtotal * (1.0 - global_discount / 100.0)
        vat = [[number(data['vat']), 0].max, 100].min
        vat_amount = discounted * vat / 100.0
        total = discounted + vat_amount
        advance = [number(data['advance']), 0].max
        data.merge(
          'subtotal' => subtotal.round(2),
          'global_discount' => global_discount,
          'vat' => vat,
          'vat_amount' => vat_amount.round(2),
          'total' => total.round(2),
          'advance' => advance.round(2),
          'balance' => (total - advance).round(2)
        )
      end

      def next_offer_number(db)
        year = Time.now.year
        nums = db['offers'].map { |o| o['number'].to_s[/OF-#{year}-(\d+)/, 1].to_i }
        "OF-#{year}-#{format('%04d', nums.max.to_i + 1)}"
      end

      def next_payment_number(db)
        year = Time.now.year
        nums = db['payments'].map { |p| p['number'].to_s[/FP-#{year}-(\d+)/, 1].to_i }
        "FP-#{year}-#{format('%04d', nums.max.to_i + 1)}"
      end

      def copy_media(source, category, base_name)
        ext = File.extname(source).downcase
        ext = '.png' if ext.empty?
        safe = base_name.to_s.gsub(/[^a-zA-Z0-9_-]/, '_')
        target = File.join(data_dir, 'media', category, "#{safe}_#{Time.now.to_i}#{ext}")
        FileUtils.cp(source, target)
        target
      end

      def file_url(path)
        p = File.expand_path(path).tr('\\', '/')
        p = "/#{p}" if p =~ /^[A-Za-z]:\//
        "file://#{CGI.escape(p).gsub('%2F', '/').gsub('+', '%20').gsub('%3A', ':')}"
      end

      def json(obj)
        JSON.generate(obj).gsub('</', '<\\/')
      end

      def h(text)
        CGI.escapeHTML(text.to_s)
      end

      def money(value, currency)
        format('%.2f %s', number(value), h(currency))
      end

      def build_print_html(offer, db)
        settings = db['settings'] || {}
        client = db['clients'].find { |c| c['id'] == offer['client_id'] } || {}
        project = Array(db['projects']).find { |p| p['id'] == offer['project_id'] } || {}
        currency = settings['currency'].to_s.empty? ? '€' : settings['currency']
        rows = offer['items'].map.with_index(1) do |item, idx|
          img = item['image_path'].to_s
          image_html = img.empty? ? '' : "<div class='item-img-wrap'><img class='item-img' src='#{h(file_url(img))}' alt='produkt'></div>"
          <<~HTML
            <tr>
              <td>#{idx}</td>
              <td><div class='item-name'>#{h(item['name'])}</div>#{image_html}<div class='muted'>#{h(item['description'])}</div></td>
              <td class='num'>#{h(item['qty'])} #{h(item['unit'])}</td>
              <td class='num'>#{money(item['price'], currency)}</td>
              <td class='num'>#{format('%.2f%%', number(item['discount']))}</td>
              <td class='num strong'>#{money(item['line_total'], currency)}</td>
            </tr>
          HTML
        end.join

        design_html = offer['design_image'].to_s.empty? ? '' : <<~HTML
          <section class='design-block'>
            <div class='section-title'>Pamja e dizajnit nga SketchUp</div>
            <img class='design-img' src='#{h(file_url(offer['design_image']))}' alt='Dizajni SketchUp'>
          </section>
        HTML

        logo_html = settings['logo_path'].to_s.empty? ? '' : "<img class='logo' src='#{h(file_url(settings['logo_path']))}' alt='logo'>"
        html = <<~HTML
          <!doctype html><html lang='sq'><head><meta charset='utf-8'>
          <meta name='viewport' content='width=device-width,initial-scale=1'>
          <title>#{h(offer['number'])}</title>
          <style>
            :root{--ink:#244663;--muted:#71879a;--line:#dceaf4;--soft:#f1f7fb;--accent:#5b9bd5}
            *{box-sizing:border-box} body{margin:0;background:#eef6fb;color:var(--ink);font:14px/1.5 'Segoe UI',Arial,Helvetica,sans-serif}
            .toolbar{position:sticky;top:0;background:#f4f9fd;border-bottom:1px solid var(--line);padding:10px;text-align:center;z-index:2}.toolbar button{background:linear-gradient(135deg,#6aa9dc,#4f91cc);color:#fff;border:0;border-radius:10px;padding:10px 18px;font-weight:700;cursor:pointer}
            .page{width:210mm;min-height:297mm;margin:16px auto;background:#fff;padding:16mm;box-shadow:0 12px 34px rgba(44,84,115,.13)}
            .head{display:flex;justify-content:space-between;gap:28px;border-bottom:2px solid #8fbddd;padding-bottom:16px}.logo{max-width:160px;max-height:75px;object-fit:contain}.company h1{font-size:21px;margin:0 0 6px}.muted{color:var(--muted);font-size:12px}.offer-meta{text-align:right}.offer-meta .big{font-size:24px;font-weight:800}
            .grid{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin:20px 0}.card{border:1px solid var(--line);border-radius:11px;padding:13px;background:#fbfdff}.label{font-size:11px;text-transform:uppercase;color:var(--muted);letter-spacing:.05em}.value{font-weight:700;margin-top:3px}.section-title{font-size:14px;font-weight:800;text-transform:uppercase;letter-spacing:.04em;margin:20px 0 8px}
            table{width:100%;border-collapse:collapse}th{background:var(--soft);font-size:11px;text-transform:uppercase;color:#475467;text-align:left}th,td{border-bottom:1px solid var(--line);padding:9px 7px;vertical-align:top}.num{text-align:right;white-space:nowrap}.strong{font-weight:800}.item-name{font-weight:700}.item-img-wrap{display:inline-flex;align-items:center;justify-content:center;width:150px;min-height:110px;max-width:100%;margin-top:8px;padding:4px;border:1px solid var(--line);border-radius:10px;background:#fff}.item-img{width:140px;height:100px;object-fit:contain;display:block}
            .totals{width:330px;margin:18px 0 0 auto}.trow{display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--line)}.trow.final{font-size:18px;font-weight:900;border-top:2px solid #8fbddd;border-bottom:0;margin-top:5px;padding-top:10px}.trow.balance{font-weight:900;color:#b96565}
            .design-block{page-break-inside:avoid}.design-img{width:100%;max-height:430px;object-fit:contain;border:1px solid var(--line);border-radius:10px;background:#f8fcff}.notes{white-space:pre-wrap;border:1px solid var(--line);border-radius:9px;padding:12px;min-height:60px}.signatures{display:grid;grid-template-columns:1fr 1fr;gap:60px;margin-top:42px}.sig{border-top:1px solid #98a2b3;padding-top:7px;text-align:center;color:var(--muted)}
            @page{size:A4;margin:0}@media print{body{background:#fff}.toolbar{display:none}.page{margin:0;width:auto;min-height:0;box-shadow:none;padding:14mm}}
          </style></head><body>
          <div class='toolbar'><button onclick='window.print()'>Printo / Ruaj PDF</button></div>
          <main class='page'>
            <header class='head'>
              <div class='company'>#{logo_html}<h1>#{h(settings['company_name'])}</h1><div class='muted'>#{h(settings['address'])}<br>#{h(settings['phone'])} #{h(settings['email'])}</div></div>
              <div class='offer-meta'><div class='label'>OFERTË</div><div class='big'>#{h(offer['number'])}</div><div>Data: #{h(offer['date'])}</div><div>Vlefshmëria: #{h(offer['valid_until'])}</div></div>
            </header>
            <div class='grid'>
              <div class='card'><div class='label'>Klienti</div><div class='value'>#{h(client['name'] || offer['client_name'])}</div><div class='muted'>#{h(client['company'])}<br>#{h(client['phone'])}<br>#{h(client['email'])}<br>#{h(client['address'])}</div></div>
              <div class='card'><div class='label'>Projekti / Përshkrimi</div><div class='value'>#{h(project['name'].to_s.empty? ? offer['title'] : project['name'])}</div><div class='muted'>#{h(project['project_code'])} #{h(project['location'])}<br>Statusi ofertës: #{h(offer['status'])}</div></div>
            </div>
            <div class='section-title'>Pozicionet</div>
            <table><thead><tr><th>#</th><th>Përshkrimi</th><th class='num'>Sasia</th><th class='num'>Çmimi</th><th class='num'>Zbritja</th><th class='num'>Totali</th></tr></thead><tbody>#{rows}</tbody></table>
            <div class='totals'>
              <div class='trow'><span>Nëntotali</span><strong>#{money(offer['subtotal'], currency)}</strong></div>
              <div class='trow'><span>Zbritja globale (#{format('%.2f', number(offer['global_discount']))}%)</span><strong>-</strong></div>
              <div class='trow'><span>TVSH (#{format('%.2f', number(offer['vat']))}%)</span><strong>#{money(offer['vat_amount'], currency)}</strong></div>
              <div class='trow final'><span>TOTALI</span><span>#{money(offer['total'], currency)}</span></div>
              <div class='trow'><span>Avansi</span><strong>#{money(offer['advance'], currency)}</strong></div>
              <div class='trow balance'><span>Mbetja</span><span>#{money(offer['balance'], currency)}</span></div>
            </div>
            #{design_html}
            <div class='section-title'>Shënime / Kushtet</div><div class='notes'>#{h(offer['notes'])}</div>
            <div class='signatures'><div class='sig'>Për kompaninë</div><div class='sig'>Klienti</div></div>
          </main></body></html>
        HTML
        safe_number = offer['number'].to_s.gsub(/[^a-zA-Z0-9_-]/, '_')
        path = File.join(data_dir, 'prints', "#{safe_number}_#{Time.now.strftime('%Y%m%d_%H%M%S')}.html")
        File.write(path, html, mode: 'w', encoding: 'UTF-8')
        path
      end


      def print_base_css
        <<~CSS
          :root{--ink:#244663;--muted:#71879a;--line:#dceaf4;--soft:#f1f7fb;--accent:#5b9bd5;--danger:#b96565}
          *{box-sizing:border-box}body{margin:0;background:#eef6fb;color:var(--ink);font:14px/1.5 'Segoe UI',Arial,Helvetica,sans-serif}
          .toolbar{position:sticky;top:0;background:#f4f9fd;border-bottom:1px solid var(--line);padding:10px;text-align:center;z-index:2}.toolbar button{background:linear-gradient(135deg,#6aa9dc,#4f91cc);color:#fff;border:0;border-radius:10px;padding:10px 18px;font-weight:700;cursor:pointer;margin:0 4px}
          .page{width:210mm;min-height:297mm;margin:16px auto;background:#fff;padding:16mm;box-shadow:0 12px 34px rgba(44,84,115,.13)}.head{display:flex;justify-content:space-between;gap:28px;border-bottom:2px solid #8fbddd;padding-bottom:16px}
          .logo{max-width:160px;max-height:70px;object-fit:contain}.company h1{font-size:21px;margin:0 0 6px}.muted{color:var(--muted);font-size:12px}.doc-meta{text-align:right}.doc-meta .big{font-size:23px;font-weight:800}.label{font-size:11px;text-transform:uppercase;color:var(--muted);letter-spacing:.05em}.value{font-weight:700;margin-top:3px}
          .grid{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin:18px 0}.card{border:1px solid var(--line);border-radius:11px;padding:13px;background:#fbfdff}.section-title{font-size:14px;font-weight:800;text-transform:uppercase;letter-spacing:.04em;margin:20px 0 8px}
          table{width:100%;border-collapse:collapse}th{background:var(--soft);font-size:10px;text-transform:uppercase;color:#475467;text-align:left}th,td{border-bottom:1px solid var(--line);padding:9px 7px;vertical-align:top}.num{text-align:right;white-space:nowrap}.strong{font-weight:800}.summary{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:18px 0}.summary .box{border:1px solid var(--line);border-radius:9px;padding:11px}.summary .box span{display:block;color:var(--muted);font-size:10px;text-transform:uppercase}.summary .box strong{font-size:18px}.summary .balance strong{color:var(--danger)}
          .amount-box{margin:22px 0;border:2px solid #9ac5e3;background:#f5fbff;border-radius:12px;padding:18px;text-align:center}.amount-box span{display:block;color:var(--muted);text-transform:uppercase;font-size:11px}.amount-box strong{display:block;font-size:31px;margin-top:5px}.notes{white-space:pre-wrap;border:1px solid var(--line);border-radius:9px;padding:12px;min-height:55px}.signatures{display:grid;grid-template-columns:1fr 1fr;gap:60px;margin-top:50px}.sig{border-top:1px solid #98a2b3;padding-top:7px;text-align:center;color:var(--muted)}
          @page{size:A4;margin:0}@media print{body{background:#fff}.toolbar{display:none}.page{margin:0;width:auto;min-height:0;box-shadow:none;padding:14mm}}
        CSS
      end

      def ledger_for_client(client_id, db)
        offers = db['offers'].select { |o| o['client_id'] == client_id }
        payments = db['payments'].select { |p| p['client_id'] == client_id }
        lines = []
        offers.each do |o|
          lines << { 'date' => o['date'], 'type' => "Ofertë #{o['number']}", 'description' => o['title'], 'debit' => number(o['total']), 'credit' => 0.0, 'number' => o['number'] }
          if number(o['advance']) > 0
            lines << { 'date' => o['date'], 'type' => "Avans nga oferta #{o['number']}", 'description' => o['title'], 'debit' => 0.0, 'credit' => number(o['advance']), 'number' => o['number'] }
          end
        end
        payments.each do |p|
          is_return = p['type'].to_s == 'Kthim'
          lines << {
            'date' => p['date'],
            'type' => [p['type'], p['number']].reject { |x| x.to_s.empty? }.join(' '),
            'description' => p['note'],
            'debit' => is_return ? number(p['amount']) : 0.0,
            'credit' => is_return ? 0.0 : number(p['amount']),
            'number' => p['number']
          }
        end
        lines.sort_by { |x| [x['date'].to_s, x['type'].to_s] }
      end

      def build_client_card_html(client_id, db)
        client = db['clients'].find { |c| c['id'] == client_id }
        return nil unless client
        settings = db['settings'] || {}
        currency = settings['currency'].to_s.empty? ? '€' : settings['currency']
        lines = ledger_for_client(client_id, db)
        debit = lines.sum { |l| number(l['debit']) }
        credit = lines.sum { |l| number(l['credit']) }
        balance = debit - credit
        rows = lines.map do |l|
          <<~HTML
            <tr><td>#{h(l['date'])}</td><td>#{h(l['type'])}</td><td>#{h(l['description'])}</td><td class='num'>#{number(l['debit']) > 0 ? money(l['debit'], currency) : ''}</td><td class='num'>#{number(l['credit']) > 0 ? money(l['credit'], currency) : ''}</td></tr>
          HTML
        end.join
        logo_html = settings['logo_path'].to_s.empty? ? '' : "<img class='logo' src='#{h(file_url(settings['logo_path']))}' alt='logo'>"
        html = <<~HTML
          <!doctype html><html lang='sq'><head><meta charset='utf-8'><title>Kartela - #{h(client['name'])}</title><style>#{print_base_css}</style></head><body>
          <div class='toolbar'><button onclick='window.print()'>Printo / Ruaj PDF</button></div><main class='page'>
            <header class='head'><div class='company'>#{logo_html}<h1>#{h(settings['company_name'])}</h1><div class='muted'>#{h(settings['address'])}<br>#{h(settings['phone'])} #{h(settings['email'])}</div></div><div class='doc-meta'><div class='label'>KARTELA E KLIENTIT</div><div class='big'>#{h(client['name'])}</div><div>Gjeneruar: #{h(Date.today.to_s)}</div></div></header>
            <div class='grid'><div class='card'><div class='label'>Klienti</div><div class='value'>#{h(client['name'])}</div><div class='muted'>#{h(client['company'])}<br>#{h(client['phone'])}<br>#{h(client['email'])}<br>#{h(client['address'])}</div></div><div class='card'><div class='label'>Shënime</div><div>#{h(client['notes'])}</div></div></div>
            <div class='summary'><div class='box'><span>Debit / Oferta</span><strong>#{money(debit, currency)}</strong></div><div class='box'><span>Kredit / Pagesa</span><strong>#{money(credit, currency)}</strong></div><div class='box balance'><span>Bilanci</span><strong>#{money(balance, currency)}</strong></div></div>
            <div class='section-title'>Historiku financiar</div><table><thead><tr><th>Data</th><th>Dokumenti</th><th>Përshkrimi</th><th class='num'>Debit</th><th class='num'>Kredit</th></tr></thead><tbody>#{rows}</tbody></table>
            <div class='signatures'><div class='sig'>Për kompaninë</div><div class='sig'>Klienti</div></div>
          </main></body></html>
        HTML
        safe = client['name'].to_s.gsub(/[^a-zA-Z0-9_-]/, '_')
        path = File.join(data_dir, 'prints', "KARTELA_#{safe}_#{Time.now.strftime('%Y%m%d_%H%M%S')}.html")
        File.write(path, html, mode: 'w', encoding: 'UTF-8')
        path
      end

      def build_payment_html(payment_id, db)
        pmt = db['payments'].find { |p| p['id'] == payment_id }
        return nil unless pmt
        client = db['clients'].find { |c| c['id'] == pmt['client_id'] } || {}
        offer = db['offers'].find { |o| o['id'] == pmt['offer_id'] } || {}
        settings = db['settings'] || {}
        currency = settings['currency'].to_s.empty? ? '€' : settings['currency']
        logo_html = settings['logo_path'].to_s.empty? ? '' : "<img class='logo' src='#{h(file_url(settings['logo_path']))}' alt='logo'>"
        html = <<~HTML
          <!doctype html><html lang='sq'><head><meta charset='utf-8'><title>#{h(pmt['number'])}</title><style>#{print_base_css}</style></head><body>
          <div class='toolbar'><button onclick='window.print()'>Printo / Ruaj PDF</button></div><main class='page'>
            <header class='head'><div class='company'>#{logo_html}<h1>#{h(settings['company_name'])}</h1><div class='muted'>#{h(settings['address'])}<br>#{h(settings['phone'])} #{h(settings['email'])}</div></div><div class='doc-meta'><div class='label'>FLETËPAGESË</div><div class='big'>#{h(pmt['number'])}</div><div>Data: #{h(pmt['date'])}</div></div></header>
            <div class='grid'><div class='card'><div class='label'>Klienti / Paguesi</div><div class='value'>#{h(client['name'])}</div><div class='muted'>#{h(client['company'])}<br>#{h(client['phone'])}<br>#{h(client['address'])}</div></div><div class='card'><div class='label'>Detajet</div><div><b>Lloji:</b> #{h(pmt['type'])}</div><div><b>Mënyra:</b> #{h(pmt['method'])}</div><div><b>Oferta:</b> #{h(offer['number'])}</div><div><b>Referenca:</b> #{h(pmt['reference'])}</div></div></div>
            <div class='amount-box'><span>Shuma e pranuar</span><strong>#{money(pmt['amount'], currency)}</strong></div>
            <div class='section-title'>Përshkrimi / Shënimi</div><div class='notes'>#{h(pmt['note'])}</div>
            <div class='signatures'><div class='sig'>Paguesi / Klienti</div><div class='sig'>Pranoi / Arkëtari</div></div>
          </main></body></html>
        HTML
        safe = pmt['number'].to_s.gsub(/[^a-zA-Z0-9_-]/, '_')
        path = File.join(data_dir, 'prints', "#{safe}_#{Time.now.strftime('%Y%m%d_%H%M%S')}.html")
        File.write(path, html, mode: 'w', encoding: 'UTF-8')
        path
      end

      def setup_ui
        cmd = UI::Command.new(PLUGIN_NAME) { open_dialog }
        cmd.tooltip = 'ARMENDI Project & Offer PRO — Projektet + Ofertat'
        cmd.status_bar_text = 'Hap qendrën e projekteve dhe ofertave'
        small = File.join(ROOT, 'assets', 'project_offer_24.png')
        large = File.join(ROOT, 'assets', 'project_offer_32.png')
        cmd.small_icon = small if File.exist?(small)
        cmd.large_icon = large if File.exist?(large)

        quick = UI::Command.new('Ruaj projektin aktual') do
          project = quick_save_current_project
          if project
            UI.messagebox("Projekti u ruajt / përditësua.\n#{project['project_code']} — #{project['name']}")
          end
        end
        quick.tooltip = 'Quick Save Project'
        quick.status_bar_text = 'Ruaj modelin aktual dhe përditëso preview-n në databazë'
        qs = File.join(ROOT, 'assets', 'quick_save_24.png')
        ql = File.join(ROOT, 'assets', 'quick_save_32.png')
        quick.small_icon = qs if File.exist?(qs)
        quick.large_icon = ql if File.exist?(ql)

        menu = UI.menu('Extensions')
        submenu = menu.add_submenu(PLUGIN_NAME)
        submenu.add_item(cmd)
        submenu.add_item(quick)

        toolbar = ::AJStudioPro.module_toolbar(PLUGIN_NAME)
        toolbar.add_item(cmd)
        toolbar.add_separator
        toolbar.add_item(quick)
        toolbar.restore
      end
    end

    class OfferProjectModelObserver < Sketchup::ModelObserver
      def onPostSaveModel(model)
        ArmendiJetishi::ProjectOfferPro.sync_saved_model(model)
      end
    end

    class OfferProjectAppObserver < Sketchup::AppObserver
      def expectsStartupModelNotifications
        true
      end
      def onNewModel(model)
        ArmendiJetishi::ProjectOfferPro.attach_model_observer(model)
      end
      def onOpenModel(model)
        ArmendiJetishi::ProjectOfferPro.attach_model_observer(model)
      end
    end

    def self.attach_model_observer(model)
      @model_observer ||= OfferProjectModelObserver.new
      model.add_observer(@model_observer)
    rescue => e
      warn "#{PLUGIN_NAME}: observer attach error #{e.message}"
    end

    def self.install_observers
      @app_observer ||= OfferProjectAppObserver.new
      Sketchup.add_observer(@app_observer)
      attach_model_observer(Sketchup.active_model)
    end

    unless file_loaded?(__FILE__)
      install_observers
      setup_ui
      file_loaded(__FILE__)
    end
  end
end
