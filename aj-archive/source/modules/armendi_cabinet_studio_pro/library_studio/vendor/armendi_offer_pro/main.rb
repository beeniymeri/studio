# frozen_string_literal: true
require 'sketchup.rb'
require 'json'
require 'fileutils'
require 'securerandom'
require 'cgi'
require 'date'
require 'time'

module ArmendiEditionDizajni3D
  module OfferPro
    PLUGIN_ID = 'armendi_offer_pro'
    PLUGIN_NAME = 'ARMENDI OFFER PRO'
    VERSION = '0.6.0'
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
        %w[media media/designs media/products media/logos prints].each { |p| FileUtils.mkdir_p(File.join(path, p)) }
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
            'logo_path' => '',
            'offer_template' => 'modern',
            'print_language' => 'sq'
          },
          'clients' => [],
          'projects' => [],
          'products' => [],
          'offers' => [],
          'offer_versions' => [],
          'payments' => []
        }
      end

      def load_db
        return default_db unless File.exist?(db_path)
        parsed = JSON.parse(File.read(db_path, encoding: 'UTF-8'))
        base = default_db
        base.merge(parsed) { |_k, old, newv| old.is_a?(Hash) && newv.is_a?(Hash) ? old.merge(newv) : newv }
      rescue => e
        warn "#{PLUGIN_NAME}: database read error: #{e.message}"
        default_db
      end

      def save_db(db)
        tmp = db_path + '.tmp'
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
          preferences_key: 'ArmendiJetishi_OfferPro_Main',
          scrollable: true,
          resizable: true,
          width: 1180,
          height: 760,
          min_width: 900,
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

        dialog.add_action_callback('save_project') do |_ctx, payload|
          data = parse_payload(payload)
          db = load_db
          data['id'] = data['id'].to_s.empty? ? SecureRandom.uuid : data['id']
          data['created_at'] ||= Time.now.iso8601
          data['updated_at'] = Time.now.iso8601
          upsert(db['projects'], data)
          save_db(db)
          push_state('Projekti u ruajt me sukses.')
        end

        dialog.add_action_callback('delete_project') do |_ctx, id|
          db = load_db
          if db['offers'].any? { |o| o['project_id'].to_s == id.to_s }
            execute_js("window.AOP && AOP.notify(#{json('Projekti ka oferta të lidhura. Hiqe lidhjen ose fshi ofertat para fshirjes së projektit.')}, 'error')")
            next
          end
          db['projects'].reject! { |x| x['id'] == id }
          save_db(db)
          push_state('Projekti u fshi.')
        end

        dialog.add_action_callback('save_product') do |_ctx, payload|
          data = parse_payload(payload)
          db = load_db
          data['id'] = data['id'].to_s.empty? ? SecureRandom.uuid : data['id']
          data['price'] = number(data['price'])
          data['cost_price'] = number(data['cost_price'])
          data['margin'] = number(data['margin'])
          data['component_key'] = data['component_key'].to_s.strip
          data['component_path'] = data['component_path'].to_s.strip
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

        dialog.add_action_callback('get_selected_component_info') do |_ctx|
          begin
            model = Sketchup.active_model
            ent = model.selection.to_a.find { |e| offerable_entity?(e) }
            unless ent
              execute_js("window.AOP && AOP.onComponentLinkInfo(#{json({ 'ok' => false, 'message' => 'Selekto një komponent ose grup në SketchUp.' })})")
              next
            end
            info = component_info(ent)
            info['ok'] = true
            execute_js("window.AOP && AOP.onComponentLinkInfo(#{json(info)})")
          rescue => e
            execute_js("window.AOP && AOP.onComponentLinkInfo(#{json({ 'ok' => false, 'message' => e.message })})")
          end
        end

        dialog.add_action_callback('import_sketchup_items') do |_ctx, scope|
          begin
            db = load_db
            result = build_offer_items_from_model(scope.to_s, db)
            execute_js("window.AOP && AOP.onSketchupItemsImported(#{json(result)})")
          rescue => e
            execute_js("window.AOP && AOP.onSketchupItemsImported(#{json({ 'ok' => false, 'message' => e.message, 'items' => [] })})")
          end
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
          existing = db['offers'].find { |o| o['id'] == data['id'] }
          if existing
            archive_offer_version!(db, existing, 'Para ruajtjes së versionit të ri')
            data['version'] = [existing['version'].to_i, 1].max + 1
            data['created_at'] ||= existing['created_at'] || Time.now.iso8601
          else
            data['version'] = 1
            data['created_at'] ||= Time.now.iso8601
          end
          data['updated_at'] = Time.now.iso8601
          upsert(db['offers'], data)
          save_db(db)
          push_state("Oferta #{data['number']} u ruajt si V#{data['version']}.", { 'saved_offer_id' => data['id'] })
        end

        dialog.add_action_callback('get_offer_versions') do |_ctx, offer_id|
          db = load_db
          versions = Array(db['offer_versions']).select { |v| v['offer_id'].to_s == offer_id.to_s }
          current = db['offers'].find { |o| o['id'].to_s == offer_id.to_s }
          payload = versions.sort_by { |v| -v['version'].to_i }
          if current
            payload.unshift({
              'id' => "current:#{current['id']}",
              'offer_id' => current['id'],
              'version' => [current['version'].to_i, 1].max,
              'saved_at' => current['updated_at'],
              'note' => 'Versioni aktual',
              'current' => true,
              'snapshot' => current
            })
          end
          execute_js("window.AOP && AOP.onOfferVersions(#{json(payload)})")
        end

        dialog.add_action_callback('restore_offer_version') do |_ctx, version_id|
          db = load_db
          version = Array(db['offer_versions']).find { |v| v['id'].to_s == version_id.to_s }
          unless version && version['snapshot'].is_a?(Hash)
            execute_js("window.AOP && AOP.notify(#{json('Versioni nuk u gjet.')}, 'error')")
            next
          end
          current = db['offers'].find { |o| o['id'].to_s == version['offer_id'].to_s }
          archive_offer_version!(db, current, 'Para rikthimit të historikut') if current
          restored = deep_copy(version['snapshot'])
          restored['id'] = version['offer_id']
          restored['version'] = [current ? current['version'].to_i : 1, version['version'].to_i].max + 1
          restored['updated_at'] = Time.now.iso8601
          upsert(db['offers'], restored)
          save_db(db)
          push_state("U rikthye historiku si V#{restored['version']}.", { 'saved_offer_id' => restored['id'] })
        end

        dialog.add_action_callback('generate_bom') do |_ctx, scope|
          begin
            result = build_bom_from_model(scope.to_s)
            execute_js("window.AOP && AOP.onBomGenerated(#{json(result)})")
          rescue => e
            execute_js("window.AOP && AOP.onBomGenerated(#{json({ 'ok' => false, 'message' => e.message, 'components' => [], 'materials' => [] })})")
          end
        end

        dialog.add_action_callback('duplicate_offer') do |_ctx, id|
          db = load_db
          source = db['offers'].find { |o| o['id'] == id }
          next unless source
          copy = Marshal.load(Marshal.dump(source))
          copy['id'] = SecureRandom.uuid
          copy['number'] = next_offer_number(db)
          copy['status'] = 'Draft'
          copy['version'] = 1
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
          'today' => Date.today.to_s,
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

      def normalize_offer(data)
        data['items'] = Array(data['items']).map do |item|
          qty = number(item['qty'])
          price = number(item['price'])
          cost_price = number(item['cost_price'])
          discount = [[number(item['discount']), 0].max, 100].min
          line_gross = qty * price
          line_total = line_gross * (1.0 - discount / 100.0)
          line_cost = qty * cost_price
          item.merge(
            'qty' => qty,
            'price' => price,
            'cost_price' => cost_price,
            'discount' => discount,
            'line_total' => line_total.round(2),
            'line_cost' => line_cost.round(2)
          )
        end
        subtotal = data['items'].sum { |i| number(i['line_total']) }
        cost_total = data['items'].sum { |i| number(i['line_cost']) }
        global_discount = [[number(data['global_discount']), 0].max, 100].min
        discounted = subtotal * (1.0 - global_discount / 100.0)
        vat = [[number(data['vat']), 0].max, 100].min
        vat_amount = discounted * vat / 100.0
        total = discounted + vat_amount
        advance = [number(data['advance']), 0].max
        profit = discounted - cost_total
        profit_margin = discounted > 0 ? (profit / discounted * 100.0) : 0.0
        data.merge(
          'subtotal' => subtotal.round(2),
          'cost_total' => cost_total.round(2),
          'profit' => profit.round(2),
          'profit_margin' => profit_margin.round(2),
          'global_discount' => global_discount,
          'vat' => vat,
          'vat_amount' => vat_amount.round(2),
          'total' => total.round(2),
          'advance' => advance.round(2),
          'balance' => (total - advance).round(2)
        )
      end

      def offerable_entity?(entity)
        entity.is_a?(Sketchup::ComponentInstance) || entity.is_a?(Sketchup::Group)
      end

      def entity_definition(entity)
        return entity.definition if entity.respond_to?(:definition) && entity.definition
        return entity.entities.parent if entity.respond_to?(:entities) && entity.entities.respond_to?(:parent)
        nil
      rescue
        nil
      end

      def normalize_component_path(path)
        value = path.to_s.strip
        return '' if value.empty?
        expanded = File.expand_path(value) rescue value
        expanded.tr('\\', '/').gsub(%r{/+}, '/').downcase
      end

      def normalized_name(value)
        value.to_s.strip.downcase.gsub(/\s+/, ' ')
      end

      def component_info(entity)
        definition = entity_definition(entity)
        source_path = ''
        category = ''
        folder = ''
        code = ''
        manufacturer = ''
        tags = ''
        if definition
          source_path = definition.get_attribute('ArmendiLibrary', 'source_path', '').to_s rescue ''
          source_path = definition.path.to_s if source_path.empty? && definition.respond_to?(:path)
          category = definition.get_attribute('ArmendiLibrary', 'category', '').to_s rescue ''
          folder = definition.get_attribute('ArmendiLibrary', 'folder', '').to_s rescue ''
          code = definition.get_attribute('ArmendiLibrary', 'code', '').to_s rescue ''
          manufacturer = definition.get_attribute('ArmendiLibrary', 'manufacturer', '').to_s rescue ''
          tags = definition.get_attribute('ArmendiLibrary', 'tags', '').to_s rescue ''
        end

        entity_name = entity.respond_to?(:name) ? entity.name.to_s.strip : ''
        definition_name = definition && definition.respond_to?(:name) ? definition.name.to_s.strip : ''
        display_name = entity_name.empty? ? definition_name : entity_name
        display_name = 'Komponent SketchUp' if display_name.empty?

        key = if source_path.to_s.strip.empty?
                base = definition_name.empty? ? display_name : definition_name
                "name:#{normalized_name(base)}"
              else
                "path:#{normalize_component_path(source_path)}"
              end

        bb = entity.bounds
        cm = 2.54
        width_cm = ((bb.max.y - bb.min.y).abs * cm).round(1)
        depth_cm = ((bb.max.x - bb.min.x).abs * cm).round(1)
        height_cm = ((bb.max.z - bb.min.z).abs * cm).round(1)

        {
          'name' => display_name,
          'definition_name' => definition_name,
          'component_key' => key,
          'component_path' => source_path.to_s,
          'category' => category,
          'folder' => folder,
          'code' => code,
          'manufacturer' => manufacturer,
          'tags' => tags,
          'width_cm' => width_cm,
          'depth_cm' => depth_cm,
          'height_cm' => height_cm
        }
      end

      def product_for_component(info, products)
        key = info['component_key'].to_s
        path = normalize_component_path(info['component_path'])
        name_candidates = [info['name'], info['definition_name']].map { |v| normalized_name(v) }.reject(&:empty?)

        Array(products).find do |product|
          pkey = product['component_key'].to_s.strip
          ppath = normalize_component_path(product['component_path'])
          next true if !pkey.empty? && pkey == key
          next true if !ppath.empty? && !path.empty? && ppath == path

          pname = normalized_name(product['name'])
          pcode = normalized_name(product['code'])
          (!pname.empty? && name_candidates.include?(pname)) ||
            (!pcode.empty? && name_candidates.any? { |candidate| candidate == pcode || candidate.include?(pcode) })
        end
      end

      def child_entities_for(entity)
        if entity.is_a?(Sketchup::Group) && entity.respond_to?(:entities)
          entity.entities
        else
          definition = entity_definition(entity)
          definition && definition.respond_to?(:entities) ? definition.entities : nil
        end
      rescue
        nil
      end

      def collect_offer_candidates(entities, products, out, include_unmatched: false, depth: 0)
        return if depth > 10
        Array(entities.to_a).each do |entity|
          next unless offerable_entity?(entity)
          info = component_info(entity)
          product = product_for_component(info, products)
          tagged = info['component_key'].to_s.start_with?('path:')
          if tagged || product
            out << [info, product]
            next
          end

          children = child_entities_for(entity)
          before = out.length
          collect_offer_candidates(children, products, out, include_unmatched: false, depth: depth + 1) if children
          out << [info, nil] if include_unmatched && out.length == before
        end
      end

      def build_offer_items_from_model(scope, db)
        model = Sketchup.active_model
        products = Array(db['products'])
        candidates = []

        if scope == 'selection'
          selected = model.selection.to_a.select { |entity| offerable_entity?(entity) }
          return { 'ok' => false, 'message' => 'Selekto së paku një komponent ose grup në SketchUp.', 'items' => [] } if selected.empty?
          collect_offer_candidates(selected, products, candidates, include_unmatched: true)
        else
          collect_offer_candidates(model.entities, products, candidates, include_unmatched: false)
        end

        if candidates.empty?
          message = scope == 'selection' ?
            'Nuk u gjet asnjë komponent i vlefshëm në selektim.' :
            'Nuk u gjetën komponentë të bibliotekës në model. Komponentët e rinj që vendosen nga Library Studio identifikohen automatikisht.'
          return { 'ok' => false, 'message' => message, 'items' => [] }
        end

        grouped = {}
        candidates.each do |info, product|
          dims_key = [info['width_cm'], info['depth_cm'], info['height_cm']].map { |v| format('%.1f', number(v)) }.join('x')
          group_key = [product ? product['id'] : info['component_key'], dims_key].join('|')
          row = grouped[group_key]
          unless row
            product_description = product ? product['description'].to_s.strip : ''
            dims = "Dimensione: #{format('%.1f', number(info['width_cm']))} × #{format('%.1f', number(info['depth_cm']))} × #{format('%.1f', number(info['height_cm']))} cm (G × Th × L)"
            description = [product_description, dims].reject(&:empty?).join(' • ')
            row = {
              'product_id' => product ? product['id'].to_s : '',
              'name' => product ? product['name'].to_s : info['name'].to_s,
              'description' => description,
              'image_path' => product ? product['image_path'].to_s : '',
              'qty' => 0,
              'unit' => product && !product['unit'].to_s.empty? ? product['unit'].to_s : 'copë',
              'price' => product ? number(product['price']) : 0.0,
              'cost_price' => product ? number(product['cost_price']) : 0.0,
              'discount' => 0.0,
              'component_key' => info['component_key'].to_s,
              'component_path' => info['component_path'].to_s,
              'matched' => !!product
            }
            grouped[group_key] = row
          end
          row['qty'] = number(row['qty']) + 1.0
        end

        items = grouped.values
        {
          'ok' => true,
          'items' => items,
          'found_count' => candidates.length,
          'position_count' => items.length,
          'matched_count' => items.count { |item| item['matched'] },
          'unmatched_count' => items.count { |item| !item['matched'] },
          'message' => "U importuan #{candidates.length} komponentë në #{items.length} pozicione. #{items.count { |item| item['matched'] }} pozicione u lidhën me çmime nga katalogu."
        }
      end


      def deep_copy(value)
        Marshal.load(Marshal.dump(value))
      rescue
        JSON.parse(JSON.generate(value))
      end

      def archive_offer_version!(db, offer, note = '')
        return unless offer.is_a?(Hash) && !offer['id'].to_s.empty?
        db['offer_versions'] ||= []
        snapshot = deep_copy(offer)
        version_no = [offer['version'].to_i, 1].max
        db['offer_versions'] << {
          'id' => SecureRandom.uuid,
          'offer_id' => offer['id'],
          'version' => version_no,
          'saved_at' => Time.now.iso8601,
          'note' => note.to_s,
          'snapshot' => snapshot
        }
        # Keep the latest 30 archived revisions per offer.
        mine = db['offer_versions'].select { |v| v['offer_id'].to_s == offer['id'].to_s }.sort_by { |v| v['saved_at'].to_s }
        if mine.length > 30
          remove_ids = mine[0, mine.length - 30].map { |v| v['id'] }
          db['offer_versions'].reject! { |v| remove_ids.include?(v['id']) }
        end
      end

      def build_bom_from_model(scope)
        model = Sketchup.active_model
        roots = if scope == 'selection'
                  selected = model.selection.to_a
                  return { 'ok' => false, 'message' => 'Selekto elementet për BOM.', 'components' => [], 'materials' => [] } if selected.empty?
                  selected
                else
                  model.entities.to_a
                end

        components = {}
        materials = {}
        walk_bom_entities(roots, Geom::Transformation.new, components, materials, 0)
        component_rows = components.values.sort_by { |r| [r['manufacturer'].to_s, r['name'].to_s] }
        material_rows = materials.values.map do |row|
          row = row.dup
          row['area_m2'] = row['area_m2'].round(3)
          row
        end.sort_by { |r| r['name'].to_s }
        {
          'ok' => true,
          'components' => component_rows,
          'materials' => material_rows,
          'component_count' => component_rows.sum { |r| r['qty'].to_i },
          'material_count' => material_rows.length,
          'message' => "BOM u gjenerua: #{component_rows.length} lloje komponentësh dhe #{material_rows.length} materiale."
        }
      end

      def walk_bom_entities(entities, transform, components, materials, depth)
        return if depth > 14
        entities.to_a.each do |entity|
          if offerable_entity?(entity)
            info = component_info(entity)
            defn = entity_definition(entity)
            code = defn ? (defn.get_attribute('ArmendiLibrary', 'code', '').to_s rescue '') : ''
            manufacturer = defn ? (defn.get_attribute('ArmendiLibrary', 'manufacturer', '').to_s rescue '') : ''
            dims = [info['width_cm'], info['depth_cm'], info['height_cm']].map { |v| format('%.1f', number(v)) }.join(' × ')
            key = [info['component_key'], dims].join('|')
            row = components[key] ||= {
              'code' => code,
              'name' => info['name'],
              'manufacturer' => manufacturer,
              'category' => info['category'],
              'dimensions_cm' => dims,
              'qty' => 0,
              'unit' => 'copë'
            }
            row['qty'] += 1
            child = child_entities_for(entity)
            child_transform = transform * (entity.respond_to?(:transformation) ? entity.transformation : Geom::Transformation.new)
            walk_bom_entities(child, child_transform, components, materials, depth + 1) if child
          elsif defined?(Sketchup::Face) && entity.is_a?(Sketchup::Face)
            material = entity.material || entity.back_material
            next unless material
            name = material.respond_to?(:display_name) ? material.display_name.to_s : material.name.to_s
            key = name.empty? ? '(Pa emër)' : name
            area_in2 = begin
              entity.area(transform)
            rescue
              entity.area
            end
            area_m2 = number(area_in2) * 0.00064516
            row = materials[key] ||= { 'name' => key, 'area_m2' => 0.0, 'unit' => 'm²' }
            row['area_m2'] += area_m2
          end
        end
      end

      def offer_labels(language)
        lang = %w[sq en de].include?(language.to_s) ? language.to_s : 'sq'
        labels = {
          'sq' => {
            'offer' => 'OFERTË', 'date' => 'Data', 'valid' => 'Vlefshmëria', 'client' => 'Klienti',
            'project' => 'Projekti / Përshkrimi', 'status' => 'Statusi', 'positions' => 'Pozicionet',
            'description' => 'Përshkrimi', 'qty' => 'Sasia', 'price' => 'Çmimi', 'discount' => 'Zbritja',
            'total' => 'Totali', 'subtotal' => 'Nëntotali', 'global_discount' => 'Zbritja globale', 'vat' => 'TVSH',
            'advance' => 'Avansi', 'balance' => 'Mbetja', 'notes' => 'Shënime / Kushtet', 'company_sig' => 'Për kompaninë',
            'client_sig' => 'Klienti', 'design' => 'Pamja e dizajnit nga SketchUp', 'print' => 'Printo / Ruaj PDF'
          },
          'en' => {
            'offer' => 'QUOTATION', 'date' => 'Date', 'valid' => 'Valid until', 'client' => 'Client',
            'project' => 'Project / Description', 'status' => 'Status', 'positions' => 'Items',
            'description' => 'Description', 'qty' => 'Qty', 'price' => 'Price', 'discount' => 'Discount',
            'total' => 'Total', 'subtotal' => 'Subtotal', 'global_discount' => 'Global discount', 'vat' => 'VAT',
            'advance' => 'Advance', 'balance' => 'Balance', 'notes' => 'Notes / Terms', 'company_sig' => 'For the company',
            'client_sig' => 'Client', 'design' => 'SketchUp design view', 'print' => 'Print / Save PDF'
          },
          'de' => {
            'offer' => 'ANGEBOT', 'date' => 'Datum', 'valid' => 'Gültig bis', 'client' => 'Kunde',
            'project' => 'Projekt / Beschreibung', 'status' => 'Status', 'positions' => 'Positionen',
            'description' => 'Beschreibung', 'qty' => 'Menge', 'price' => 'Preis', 'discount' => 'Rabatt',
            'total' => 'Gesamt', 'subtotal' => 'Zwischensumme', 'global_discount' => 'Gesamtrabatt', 'vat' => 'MwSt.',
            'advance' => 'Anzahlung', 'balance' => 'Restbetrag', 'notes' => 'Notizen / Bedingungen', 'company_sig' => 'Für das Unternehmen',
            'client_sig' => 'Kunde', 'design' => 'SketchUp-Entwurfsansicht', 'print' => 'Drucken / PDF speichern'
          }
        }
        labels[lang]
      end

      def template_overrides(template)
        case template.to_s
        when 'classic'
          ':root{--ink:#202428;--muted:#6b7075;--line:#d3d6d9;--soft:#f3f3f3;--accent:#303840}.page{box-shadow:none}.head{border-bottom-color:#303840}.card{border-radius:2px;background:#fff}.trow.final{border-top-color:#303840}'
        when 'minimal'
          ':root{--ink:#27323a;--muted:#7a8790;--line:#e6eaed;--soft:#fafbfc;--accent:#7a8790}.page{box-shadow:none}.head{border-bottom:1px solid var(--line)}.card{border:0;border-radius:0;padding-left:0;background:#fff}.design-img{border-radius:2px}.trow.final{border-top:1px solid var(--ink)}'
        else
          ''
        end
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
        project = db['projects'].find { |p| p['id'] == offer['project_id'] } || {}
        currency = settings['currency'].to_s.empty? ? '€' : settings['currency']
        language = offer['print_language'].to_s.empty? ? settings['print_language'].to_s : offer['print_language'].to_s
        language = 'sq' unless %w[sq en de].include?(language)
        template = offer['template'].to_s.empty? ? settings['offer_template'].to_s : offer['template'].to_s
        template = 'modern' unless %w[modern classic minimal].include?(template)
        labels = offer_labels(language)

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
            <div class='section-title'>#{h(labels['design'])}</div>
            <img class='design-img' src='#{h(file_url(offer['design_image']))}' alt='SketchUp'>
          </section>
        HTML

        logo_html = settings['logo_path'].to_s.empty? ? '' : "<img class='logo' src='#{h(file_url(settings['logo_path']))}' alt='logo'>"
        project_title = project['name'].to_s.empty? ? offer['title'].to_s : project['name'].to_s
        project_ref = project['code'].to_s.empty? ? '' : "<br>#{h(project['code'])}"
        html = <<~HTML
          <!doctype html><html lang='#{h(language)}'><head><meta charset='utf-8'>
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
            #{template_overrides(template)}
            @page{size:A4;margin:0}@media print{body{background:#fff}.toolbar{display:none}.page{margin:0;width:auto;min-height:0;box-shadow:none;padding:14mm}}
          </style></head><body>
          <div class='toolbar'><button onclick='window.print()'>#{h(labels['print'])}</button></div>
          <main class='page'>
            <header class='head'>
              <div class='company'>#{logo_html}<h1>#{h(settings['company_name'])}</h1><div class='muted'>#{h(settings['address'])}<br>#{h(settings['phone'])} #{h(settings['email'])}</div></div>
              <div class='offer-meta'><div class='label'>#{h(labels['offer'])} • V#{[offer['version'].to_i, 1].max}</div><div class='big'>#{h(offer['number'])}</div><div>#{h(labels['date'])}: #{h(offer['date'])}</div><div>#{h(labels['valid'])}: #{h(offer['valid_until'])}</div></div>
            </header>
            <div class='grid'>
              <div class='card'><div class='label'>#{h(labels['client'])}</div><div class='value'>#{h(client['name'] || offer['client_name'])}</div><div class='muted'>#{h(client['company'])}<br>#{h(client['phone'])}<br>#{h(client['email'])}<br>#{h(client['address'])}</div></div>
              <div class='card'><div class='label'>#{h(labels['project'])}</div><div class='value'>#{h(project_title)}</div><div class='muted'>#{h(labels['status'])}: #{h(offer['status'])}#{project_ref}</div></div>
            </div>
            <div class='section-title'>#{h(labels['positions'])}</div>
            <table><thead><tr><th>#</th><th>#{h(labels['description'])}</th><th class='num'>#{h(labels['qty'])}</th><th class='num'>#{h(labels['price'])}</th><th class='num'>#{h(labels['discount'])}</th><th class='num'>#{h(labels['total'])}</th></tr></thead><tbody>#{rows}</tbody></table>
            <div class='totals'>
              <div class='trow'><span>#{h(labels['subtotal'])}</span><strong>#{money(offer['subtotal'], currency)}</strong></div>
              <div class='trow'><span>#{h(labels['global_discount'])} (#{format('%.2f', number(offer['global_discount']))}%)</span><strong>-</strong></div>
              <div class='trow'><span>#{h(labels['vat'])} (#{format('%.2f', number(offer['vat']))}%)</span><strong>#{money(offer['vat_amount'], currency)}</strong></div>
              <div class='trow final'><span>#{h(labels['total']).upcase}</span><span>#{money(offer['total'], currency)}</span></div>
              <div class='trow'><span>#{h(labels['advance'])}</span><strong>#{money(offer['advance'], currency)}</strong></div>
              <div class='trow balance'><span>#{h(labels['balance'])}</span><span>#{money(offer['balance'], currency)}</span></div>
            </div>
            #{design_html}
            <div class='section-title'>#{h(labels['notes'])}</div><div class='notes'>#{h(offer['notes'])}</div>
            <div class='signatures'><div class='sig'>#{h(labels['company_sig'])}</div><div class='sig'>#{h(labels['client_sig'])}</div></div>
          </main></body></html>
        HTML
        safe_number = offer['number'].to_s.gsub(/[^a-zA-Z0-9_-]/, '_')
        path = File.join(data_dir, 'prints', "#{safe_number}_V#{[offer['version'].to_i, 1].max}_#{language}_#{template}_#{Time.now.strftime('%Y%m%d_%H%M%S')}.html")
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
        cmd.tooltip = 'Oferta profesionale nga SketchUp'
        cmd.status_bar_text = 'Hap ARMENDI OFFER PRO'
        small = File.join(ROOT, 'assets', 'icon_24.png')
        large = File.join(ROOT, 'assets', 'icon_32.png')
        cmd.small_icon = small if File.exist?(small)
        cmd.large_icon = large if File.exist?(large)

        UI.menu('Extensions').add_item(cmd)
        toolbar = ::AJStudioPro.module_toolbar(PLUGIN_NAME)
        toolbar.add_item(cmd)
        toolbar.restore
      end
    end

    unless file_loaded?(__FILE__)
      # Integrated in Armendi Edition Dizajni 3D toolbar/menu.
      # Do not create a second standalone toolbar here.
      file_loaded(__FILE__)
    end
  end
end
