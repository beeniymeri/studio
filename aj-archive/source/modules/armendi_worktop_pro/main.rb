# frozen_string_literal: true

require 'sketchup.rb'
require 'json'

module ArmendiJetishi
  module WorktopPro
    extend self

    PLUGIN_ID = 'armendi_worktop_pro'
    VERSION = '1.0.0'
    DICT = 'ArmendiWorktop'
    ASSET_DIR = File.join(__dir__, 'assets')

    PRESETS = {
      'compact' => { label: 'Kompakt', depth: 600.0, thickness: 12.0, color: [58, 58, 58] },
      'granite' => { label: 'Granit', depth: 600.0, thickness: 30.0, color: [90, 92, 94] },
      'quartz'  => { label: 'Kuarc', depth: 600.0, thickness: 20.0, color: [218, 216, 207] },
      'board40' => { label: 'Drrasë 4 cm', depth: 600.0, thickness: 40.0, color: [173, 126, 82] },
      'custom'  => { label: 'Custom', depth: 600.0, thickness: 38.0, color: [190, 190, 190] }
    }.freeze

    DEFAULTS = {
      'material' => 'quartz',
      'depth_mm' => 600.0,
      'thickness_mm' => 20.0,
      'rounded_front' => false,
      'round_radius_mm' => 8.0,
      'flip_depth' => false,
      'mode' => '2point'
    }.freeze

    def show_dialog
      if @dialog && @dialog.visible?
        @dialog.bring_to_front
        return
      end

      @dialog = UI::HtmlDialog.new(
        dialog_title: 'Armendi Worktop PRO',
        preferences_key: 'armendi.worktop.pro.dialog',
        scrollable: true,
        resizable: true,
        width: 470,
        height: 690,
        min_width: 430,
        min_height: 600,
        style: UI::HtmlDialog::STYLE_DIALOG
      )

      @dialog.set_html(dialog_html)
      @dialog.add_action_callback('start_tool') do |_context, json|
        begin
          options = sanitize_options(JSON.parse(json.to_s))
          save_defaults(options)
          Sketchup.active_model.select_tool(WorktopTool.new(options))
        rescue StandardError => e
          UI.messagebox("Nuk mund të niset mjeti.\n#{e.message}")
        end
      end
      @dialog.add_action_callback('get_defaults') do |_context|
        defaults = load_defaults
        @dialog.execute_script("window.applyDefaults(#{defaults.to_json})") if @dialog
      end
      @dialog.add_action_callback('preset_changed') do |_context, key|
        preset = PRESETS[key.to_s] || PRESETS['custom']
        @dialog.execute_script("window.applyPreset(#{preset.merge(key: key.to_s).to_json})") if @dialog
      end
      @dialog.set_on_closed { @dialog = nil }
      @dialog.show
    end

    def sanitize_options(raw)
      material_key = raw['material'].to_s
      material_key = 'custom' unless PRESETS.key?(material_key)
      {
        'material' => material_key,
        'depth_mm' => clamp(raw['depth_mm'].to_f, 50.0, 2000.0),
        'thickness_mm' => clamp(raw['thickness_mm'].to_f, 2.0, 150.0),
        'rounded_front' => !!raw['rounded_front'],
        'round_radius_mm' => clamp(raw['round_radius_mm'].to_f, 0.0, 75.0),
        'flip_depth' => !!raw['flip_depth'],
        'mode' => raw['mode'].to_s == '4point' ? '4point' : '2point'
      }
    end

    def clamp(value, min, max)
      [[value, min].max, max].min
    end

    def load_defaults
      result = DEFAULTS.dup
      result.keys.each do |key|
        saved = Sketchup.read_default(PLUGIN_ID, key, nil)
        next if saved.nil?
        result[key] = case DEFAULTS[key]
                      when TrueClass, FalseClass
                        saved == true || saved.to_s == 'true'
                      when Float
                        saved.to_f
                      else
                        saved.to_s
                      end
      end
      result
    end

    def save_defaults(options)
      options.each { |key, value| Sketchup.write_default(PLUGIN_ID, key, value) }
    end

    def dialog_html
      <<~HTML
        <!doctype html>
        <html lang="sq">
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1">
          <style>
            :root { color-scheme: light; --bg:#f5f7fa; --card:#ffffff; --ink:#17202a; --muted:#6b7280; --line:#dfe4ea; --accent:#1264a3; --accent2:#0b4f84; }
            * { box-sizing:border-box; }
            body { margin:0; font-family:Segoe UI, Arial, sans-serif; background:var(--bg); color:var(--ink); }
            .head { padding:18px 20px 14px; background:linear-gradient(135deg,#17202a,#2d4059); color:#fff; }
            .head h1 { margin:0; font-size:20px; }
            .head p { margin:6px 0 0; opacity:.8; font-size:12px; }
            .wrap { padding:14px; }
            .card { background:var(--card); border:1px solid var(--line); border-radius:12px; padding:14px; margin-bottom:12px; box-shadow:0 2px 8px rgba(0,0,0,.04); }
            .title { font-weight:700; font-size:13px; margin-bottom:10px; }
            .materials { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
            .mat { border:1px solid var(--line); border-radius:10px; padding:10px; cursor:pointer; background:#fff; text-align:left; }
            .mat.active { border:2px solid var(--accent); padding:9px; box-shadow:0 0 0 2px rgba(18,100,163,.10); }
            .mat b { display:block; font-size:13px; }
            .mat span { display:block; color:var(--muted); font-size:11px; margin-top:2px; }
            .grid2 { display:grid; grid-template-columns:1fr 1fr; gap:10px; }
            label { display:block; font-size:11px; color:var(--muted); margin-bottom:5px; }
            input[type=number], select { width:100%; height:36px; border:1px solid var(--line); border-radius:8px; padding:0 10px; font-size:13px; background:#fff; }
            .row { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:8px 0; border-bottom:1px solid #eef1f4; }
            .row:last-child { border-bottom:0; }
            .row .desc b { display:block; font-size:13px; }
            .row .desc span { color:var(--muted); font-size:11px; }
            .switch { position:relative; width:44px; height:24px; flex:0 0 auto; }
            .switch input { display:none; }
            .slider { position:absolute; inset:0; border-radius:999px; background:#cbd5e1; cursor:pointer; transition:.15s; }
            .slider:after { content:''; position:absolute; width:18px; height:18px; left:3px; top:3px; background:white; border-radius:50%; transition:.15s; box-shadow:0 1px 3px rgba(0,0,0,.3); }
            .switch input:checked + .slider { background:var(--accent); }
            .switch input:checked + .slider:after { transform:translateX(20px); }
            .mode { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
            .mode button { height:42px; border:1px solid var(--line); background:#fff; border-radius:9px; cursor:pointer; font-weight:600; }
            .mode button.active { color:#fff; background:var(--accent); border-color:var(--accent); }
            .apply { width:100%; height:48px; border:0; border-radius:11px; background:var(--accent); color:#fff; font-size:15px; font-weight:700; cursor:pointer; box-shadow:0 4px 12px rgba(18,100,163,.22); }
            .apply:hover { background:var(--accent2); }
            .hint { color:var(--muted); font-size:11px; line-height:1.45; margin-top:9px; }
            .radiusWrap.disabled { opacity:.45; pointer-events:none; }
          </style>
        </head>
        <body>
          <div class="head"><h1>ARMENDI WORKTOP PRO</h1><p>Drrasa pune për kuzhina • vendosje me maus</p></div>
          <div class="wrap">
            <div class="card">
              <div class="title">1. Lloji i drrasës</div>
              <div class="materials" id="materials">
                <button class="mat" data-key="compact" onclick="pickMaterial('compact')"><b>Kompakt</b><span>12 mm • 600 mm</span></button>
                <button class="mat" data-key="granite" onclick="pickMaterial('granite')"><b>Granit</b><span>30 mm • 600 mm</span></button>
                <button class="mat" data-key="quartz" onclick="pickMaterial('quartz')"><b>Kuarc</b><span>20 mm • 600 mm</span></button>
                <button class="mat" data-key="board40" onclick="pickMaterial('board40')"><b>Drrasë 4 cm</b><span>40 mm • 600 mm</span></button>
                <button class="mat" data-key="custom" onclick="pickMaterial('custom')"><b>Custom</b><span>dimensione manuale</span></button>
              </div>
            </div>

            <div class="card">
              <div class="title">2. Dimensionet</div>
              <div class="grid2">
                <div><label>Thellësia (mm)</label><input id="depth" type="number" min="50" max="2000" step="1"></div>
                <div><label>Trashësia (mm)</label><input id="thickness" type="number" min="2" max="150" step="1"></div>
              </div>
              <div id="radiusWrap" class="radiusWrap disabled" style="margin-top:10px"><label>Rrezja e rrumbullakimit ballor (mm)</label><input id="radius" type="number" min="0" max="75" step="1"></div>
            </div>

            <div class="card">
              <div class="title">3. Forma / drejtimi</div>
              <div class="row"><div class="desc"><b>Balli i rrumbullakët</b><span>Rrumbullakon skajin e sipërm ballor</span></div><label class="switch"><input id="rounded" type="checkbox" onchange="toggleRadius()"><span class="slider"></span></label></div>
              <div class="row"><div class="desc"><b>Kthe thellësinë</b><span>E vendos drrasën në anën tjetër të vijës</span></div><label class="switch"><input id="flip" type="checkbox"><span class="slider"></span></label></div>
            </div>

            <div class="card">
              <div class="title">4. Mënyra e vendosjes</div>
              <div class="mode"><button id="m2" onclick="setMode('2point')">2 pika • Shpejt</button><button id="m4" onclick="setMode('4point')">4 pika • Formë</button></div>
              <div class="hint" id="modeHint"></div>
            </div>

            <button class="apply" onclick="startTool()">APLIKO & VENDOS NË SKETCHUP</button>
            <div class="hint">ESC = anulo • Backspace = hiq pikën e fundit në mënyrën 4 pika. Në mënyrën 2 pika mund të shkruash gjatësinë nga tastiera pas klikimit të parë.</div>
          </div>
          <script>
            let state = { material:'quartz', mode:'2point' };
            function pickMaterial(key){ state.material=key; document.querySelectorAll('.mat').forEach(x=>x.classList.toggle('active',x.dataset.key===key)); sketchup.preset_changed(key); }
            function applyPreset(p){ document.getElementById('depth').value=p.depth; document.getElementById('thickness').value=p.thickness; }
            function setMode(mode){ state.mode=mode; document.getElementById('m2').classList.toggle('active',mode==='2point'); document.getElementById('m4').classList.toggle('active',mode==='4point'); document.getElementById('modeHint').textContent = mode==='2point' ? 'Kliko fillimin, lëviz mausin dhe kliko fundin. Thellësia krijohet automatikisht.' : 'Kliko 4 qoshet e drrasës. Pika e katërt e përfundon dhe krijon formën.'; }
            function toggleRadius(){ const on=document.getElementById('rounded').checked; document.getElementById('radiusWrap').classList.toggle('disabled',!on); }
            function startTool(){ const data={material:state.material,depth_mm:+document.getElementById('depth').value,thickness_mm:+document.getElementById('thickness').value,rounded_front:document.getElementById('rounded').checked,round_radius_mm:+document.getElementById('radius').value,flip_depth:document.getElementById('flip').checked,mode:state.mode}; sketchup.start_tool(JSON.stringify(data)); }
            function applyDefaults(d){ state.material=d.material||'quartz'; document.getElementById('depth').value=d.depth_mm||600; document.getElementById('thickness').value=d.thickness_mm||20; document.getElementById('rounded').checked=!!d.rounded_front; document.getElementById('radius').value=d.round_radius_mm||8; document.getElementById('flip').checked=!!d.flip_depth; setMode(d.mode||'2point'); document.querySelectorAll('.mat').forEach(x=>x.classList.toggle('active',x.dataset.key===state.material)); toggleRadius(); }
            window.applyDefaults=applyDefaults; window.applyPreset=applyPreset;
            document.addEventListener('DOMContentLoaded',()=>sketchup.get_defaults());
          </script>
        </body>
        </html>
      HTML
    end

    class WorktopTool
      def initialize(options)
        @options = options
        @input = Sketchup::InputPoint.new
        @hover = Sketchup::InputPoint.new
        @points = []
        @mouse_point = nil
        @last_direction = nil
      end

      def activate
        Sketchup.set_status_text(status_prompt, SB_PROMPT)
        Sketchup.set_status_text('', SB_VCB_LABEL)
        Sketchup.set_status_text('', SB_VCB_VALUE)
      end

      def deactivate(view)
        view.invalidate if view
      end

      def onCancel(_reason, view)
        if @points.empty?
          Sketchup.active_model.select_tool(nil)
        else
          @points.clear
          @mouse_point = nil
          Sketchup.set_status_text(status_prompt, SB_PROMPT)
          view.invalidate
        end
      end

      def onKeyDown(key, _repeat, _flags, view)
        return unless @options['mode'] == '4point'
        if key == 8 || key == 46
          @points.pop
          view.invalidate
          Sketchup.set_status_text(status_prompt, SB_PROMPT)
        end
      end

      def onMouseMove(_flags, x, y, view)
        @hover.pick(view, x, y)
        return unless @hover.valid?

        p = @hover.position
        if @points.any?
          p = project_to_horizontal(p, @points.first)
        end
        @mouse_point = p
        if @points.any? && @options['mode'] == '2point'
          v = @mouse_point - @points.first
          if v.length > 0.1.mm
            @last_direction = Geom::Vector3d.new(v.x, v.y, 0)
            Sketchup.set_status_text(format_length(@last_direction.length), SB_VCB_VALUE)
          end
        end
        view.invalidate
      end

      def onLButtonDown(_flags, x, y, view)
        @input.pick(view, x, y)
        return unless @input.valid?

        p = @input.position
        p = project_to_horizontal(p, @points.first) if @points.any?

        if @options['mode'] == '2point'
          handle_two_point_click(p, view)
        else
          handle_four_point_click(p, view)
        end
      rescue StandardError => e
        UI.messagebox("Gabim gjatë krijimit të drrasës:\n#{e.message}")
        reset_tool(view)
      end

      def onUserText(text, view)
        return unless @options['mode'] == '2point' && @points.length == 1 && @last_direction
        length = Sketchup.parse_length(text.to_s)
        return unless length && length > 0

        dir = @last_direction.clone
        dir.length = length
        endpoint = @points.first.offset(dir)
        create_two_point(@points.first, endpoint)
        reset_tool(view, keep_active: true)
      rescue StandardError => e
        UI.beep
        Sketchup.set_status_text("Vlerë jo valide: #{e.message}", SB_PROMPT)
      end

      def draw(view)
        return if @points.empty?
        view.line_width = 2
        view.line_stipple = ''

        if @options['mode'] == '2point'
          return unless @mouse_point
          pts = preview_rectangle(@points.first, @mouse_point)
          return unless pts
          view.drawing_color = 'deepskyblue'
          view.draw(GL_LINE_LOOP, pts)
          view.draw(GL_LINES, @points.first, @mouse_point)
        else
          pts = @points.dup
          pts << @mouse_point if @mouse_point && @points.length < 4
          if pts.length >= 2
            view.drawing_color = 'deepskyblue'
            view.draw(GL_LINE_STRIP, pts)
          end
          if @points.length == 3 && @mouse_point
            view.draw(GL_LINES, @mouse_point, @points.first)
          end
        end
      end

      private

      def handle_two_point_click(point, view)
        if @points.empty?
          @points << point
          Sketchup.set_status_text('Lëviz mausin te pika e fundit dhe kliko. Mund të shkruash edhe gjatësinë.', SB_PROMPT)
          Sketchup.set_status_text('Gjatësia', SB_VCB_LABEL)
        else
          return if horizontal_distance(@points.first, point) < 1.mm
          create_two_point(@points.first, point)
          reset_tool(view, keep_active: true)
        end
      end

      def handle_four_point_click(point, view)
        return if @points.any? && point.distance(@points.last) < 1.mm
        @points << point
        if @points.length == 4
          create_four_point(@points)
          reset_tool(view, keep_active: true)
        else
          Sketchup.set_status_text("Pika #{@points.length}/4 u vendos. Zgjidh pikën #{@points.length + 1}.", SB_PROMPT)
        end
      end

      def create_two_point(p0, p1)
        model = Sketchup.active_model
        model.start_operation('Krijo drrasë pune', true)

        dir = Geom::Vector3d.new(p1.x - p0.x, p1.y - p0.y, 0)
        raise 'Gjatësia është shumë e vogël.' if dir.length < 1.mm
        length = dir.length
        dir.normalize!

        side = Z_AXIS.cross(dir)
        side.reverse! if @options['flip_depth']
        side.normalize!

        group = model.active_entities.add_group
        group.name = group_name(length)
        entities = group.entities

        profile = build_cross_section(@options['depth_mm'].mm, @options['thickness_mm'].mm)
        start_loop = profile.map { |y, z| p0.offset(side, y).offset(Z_AXIS, z) }
        end_loop = profile.map { |y, z| p0.offset(dir, length).offset(side, y).offset(Z_AXIS, z) }

        face0 = entities.add_face(start_loop)
        face1 = entities.add_face(end_loop.reverse)
        raise 'Nuk u krijua profili i drrasës.' unless face0 && face1

        profile.length.times do |i|
          j = (i + 1) % profile.length
          entities.add_face(start_loop[i], start_loop[j], end_loop[j], end_loop[i])
        end

        apply_material(group)
        set_metadata(group, length.to_mm, @options['depth_mm'])
        model.selection.clear
        model.selection.add(group)
        model.commit_operation
      rescue StandardError
        model.abort_operation if model
        raise
      end

      def create_four_point(points)
        model = Sketchup.active_model
        model.start_operation('Krijo drrasë pune 4 pika', true)
        z = points.first.z
        pts = points.map { |p| Geom::Point3d.new(p.x, p.y, z) }

        group = model.active_entities.add_group
        group.name = "Drrasa e punës - #{preset_label}"
        face = group.entities.add_face(pts)
        raise '4 pikat nuk krijojnë një sipërfaqe të vlefshme. Provoji në rend rreth perimetrit.' unless face
        face.reverse! if face.normal.z < 0
        face.pushpull(@options['thickness_mm'].mm)

        apply_material(group)
        perimeter = pts.each_with_index.sum { |p, i| p.distance(pts[(i + 1) % pts.length]) }
        group.set_attribute(DICT, 'perimeter_mm', perimeter.to_mm)
        set_metadata(group, nil, nil)
        model.selection.clear
        model.selection.add(group)
        model.commit_operation
      rescue StandardError
        model.abort_operation if model
        raise
      end

      def build_cross_section(depth, thickness)
        return [[0, 0], [depth, 0], [depth, thickness], [0, thickness]] unless @options['rounded_front']

        radius = [@options['round_radius_mm'].mm, thickness - 0.1.mm, depth - 0.1.mm].min
        return [[0, 0], [depth, 0], [depth, thickness], [0, thickness]] if radius <= 0.1.mm

        # Rrumbullakim i skajit të sipërm ballor në planin Y/Z.
        # Fillon në faqen e sipërme në Y=radius dhe përfundon në faqen ballore Y=0.
        segments = 10
        center_y = radius
        center_z = thickness - radius
        arc = (0..segments).map do |i|
          angle = (90.0 + (90.0 * i / segments)).degrees
          y = center_y + Math.cos(angle) * radius
          z = center_z + Math.sin(angle) * radius
          [y, z]
        end
        [[0, 0], [depth, 0], [depth, thickness], [radius, thickness]] + arc[1..-1]
      end

      def apply_material(group)
        preset = PRESETS[@options['material']] || PRESETS['custom']
        materials = Sketchup.active_model.materials
        name = "AJ Worktop - #{preset[:label]}"
        material = materials[name] || materials.add(name)
        material.color = Sketchup::Color.new(*preset[:color])
        group.material = material
        group.entities.grep(Sketchup::Face).each do |face|
          face.material = material
          face.back_material = material
        end
      end

      def set_metadata(group, length_mm, depth_mm)
        group.set_attribute(DICT, 'version', VERSION)
        group.set_attribute(DICT, 'type', @options['material'])
        group.set_attribute(DICT, 'label', preset_label)
        group.set_attribute(DICT, 'length_mm', length_mm) if length_mm
        group.set_attribute(DICT, 'depth_mm', depth_mm) if depth_mm
        group.set_attribute(DICT, 'thickness_mm', @options['thickness_mm'])
        group.set_attribute(DICT, 'rounded_front', @options['rounded_front'])
        group.set_attribute(DICT, 'round_radius_mm', @options['round_radius_mm'])
        group.set_attribute(DICT, 'placement_mode', @options['mode'])
      end

      def group_name(length)
        "Drrasa e punës - #{preset_label} - #{length.to_mm.round}x#{@options['depth_mm'].round}x#{@options['thickness_mm'].round} mm"
      end

      def preset_label
        (PRESETS[@options['material']] || PRESETS['custom'])[:label]
      end

      def preview_rectangle(p0, p1)
        dir = Geom::Vector3d.new(p1.x - p0.x, p1.y - p0.y, 0)
        return nil if dir.length < 1.mm
        dir.normalize!
        side = Z_AXIS.cross(dir)
        side.reverse! if @options['flip_depth']
        side.normalize!
        depth = @options['depth_mm'].mm
        [p0, p1, p1.offset(side, depth), p0.offset(side, depth)]
      end

      def project_to_horizontal(point, origin)
        Geom::Point3d.new(point.x, point.y, origin.z)
      end

      def horizontal_distance(a, b)
        Math.sqrt((b.x - a.x)**2 + (b.y - a.y)**2)
      end

      def format_length(length)
        Sketchup.format_length(length)
      rescue StandardError
        "#{length.to_mm.round(1)} mm"
      end

      def reset_tool(view, keep_active: false)
        @points.clear
        @mouse_point = nil
        @last_direction = nil
        Sketchup.set_status_text(status_prompt, SB_PROMPT)
        Sketchup.set_status_text('', SB_VCB_LABEL)
        Sketchup.set_status_text('', SB_VCB_VALUE)
        view.invalidate
        Sketchup.active_model.select_tool(nil) unless keep_active
      end

      def status_prompt
        if @options['mode'] == '4point'
          'Kliko pikën 1 nga 4 për konturin e drrasës së punës.'
        else
          'Kliko pikën e parë të drrasës së punës.'
        end
      end
    end

    unless file_loaded?(__FILE__)
      command = UI::Command.new('Armendi Worktop PRO') { show_dialog }
      command.tooltip = 'Armendi Worktop PRO - krijo drrasa pune'
      command.status_bar_text = 'Krijo drrasa pune për kuzhina me 2 ose 4 pika.'
      icon_small = File.join(ASSET_DIR, 'worktop_16.png')
      icon_large = File.join(ASSET_DIR, 'worktop_24.png')
      command.small_icon = icon_small if File.exist?(icon_small)
      command.large_icon = icon_large if File.exist?(icon_large)

      toolbar = ::AJStudioPro.module_toolbar('Armendi Worktop PRO')
      toolbar.add_item(command)
      toolbar.restore

      menu = UI.menu('Extensions').add_submenu('Armendi Worktop PRO')
      menu.add_item(command)
      menu.add_separator
      menu.add_item('Rreth plugin-it') { UI.messagebox("Armendi Worktop PRO v#{VERSION}\nArmendi Jetishi\nKrijim drrasash pune për kuzhina.") }

      file_loaded(__FILE__)
    end
  end
end
