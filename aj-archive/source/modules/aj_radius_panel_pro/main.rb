# frozen_string_literal: true
require 'sketchup.rb'
require 'json'
require 'time'
require 'cgi'
require 'fileutils'

module AJ
  module RadiusPanelPro
    extend self

    TITLE = 'AJ Radius Panel PRO'.freeze
    VERSION = '1.3.8'.freeze
    DICT = 'AJ_RADIUS_PANEL_PRO'.freeze
    PART_DICT = 'AJ_CABINET_PART'.freeze
    SEGMENTS = 48
    FRONT_ROLE_RE = /(front|door|der[eë]|drawerfront|sirtar.*front)/i.freeze

    def show_dialog
      root = selected_container
      unless root
        UI.messagebox('Selekto një korpus, panel, Group ose Component dhe hape AJ Radius Panel PRO.')
        return
      end
      remember_root(root)
      @dialog.close if @dialog && @dialog.visible? rescue nil
      @dialog = UI::HtmlDialog.new(
        dialog_title: TITLE,
        preferences_key: 'AJ_RADIUS_PANEL_PRO_V138',
        scrollable: true,
        resizable: true,
        width: 640,
        height: 790,
        style: UI::HtmlDialog::STYLE_DIALOG
      )
      @dialog.set_html(dialog_html(root_info(root)))
      @dialog.add_action_callback('apply') { |_c, j| safe_call { apply_operation(JSON.parse(j.to_s)) } }
      @dialog.add_action_callback('technical') { |_c, j| safe_call { print_technical_report(JSON.parse(j.to_s)) } }
      @dialog.add_action_callback('refresh') { |_c| refresh_dialog }
      @dialog.show
    end

    def safe_call
      yield
    rescue => e
      warn "[AJ Radius Panel PRO] #{e.class}: #{e.message}\n#{Array(e.backtrace).first(12).join("\n")}" 
      UI.messagebox("AJ Radius Panel PRO — gabim:\n#{e.class}: #{e.message}")
    end

    def selected_container
      s = Sketchup.active_model.selection
      return nil unless s.length == 1
      e = s.first
      (e.is_a?(Sketchup::Group) || e.is_a?(Sketchup::ComponentInstance)) ? e : nil
    end

    # Keep a safe reference to the last cabinet used by this module. This lets
    # the technical report work immediately after Apply even when another tool
    # clears the SketchUp selection. persistent_id survives ordinary edits.
    def remember_root(root, opts = nil)
      return unless root && root.valid?
      @last_root_pid = root.persistent_id if root.respond_to?(:persistent_id)
      @last_opts = opts ? JSON.parse(JSON.generate(opts)) : @last_opts
    rescue StandardError
      @last_root_pid = nil
    end

    def remembered_root
      return nil unless @last_root_pid
      m = Sketchup.active_model
      if m.respond_to?(:find_entity_by_persistent_id)
        e = m.find_entity_by_persistent_id(@last_root_pid)
        return e if e && e.valid? && (e.is_a?(Sketchup::Group) || e.is_a?(Sketchup::ComponentInstance))
      end
      nil
    rescue StandardError
      nil
    end

    def report_root
      selected_container || remembered_root
    end

    def child_entities(ent)
      ent.is_a?(Sketchup::ComponentInstance) ? ent.definition.entities : ent.entities
    end

    def local_bounds(ent)
      return ent.definition.bounds if ent.is_a?(Sketchup::ComponentInstance)
      return ent.local_bounds if ent.respond_to?(:local_bounds)
      child_entities(ent).bounds
    end

    def editable_entities(ent)
      if ent.is_a?(Sketchup::ComponentInstance)
        ent.make_unique
        ent.definition.entities
      else
        ent.entities
      end
    end

    def raw_geometry?(ent)
      child_entities(ent).any? { |x| x.is_a?(Sketchup::Face) }
    rescue StandardError
      false
    end

    def erase_raw_geometry_only!(ents)
      raw = ents.to_a.select { |x| x.is_a?(Sketchup::Face) || x.is_a?(Sketchup::Edge) }
      ents.erase_entities(raw) unless raw.empty?
    end

    def role_for(ent)
      values = []
      values << ent.get_attribute(PART_DICT, 'role', nil) if ent.respond_to?(:get_attribute)
      values << ent.get_attribute(DICT, 'role', nil) if ent.respond_to?(:get_attribute)
      if ent.is_a?(Sketchup::ComponentInstance)
        values << ent.definition.get_attribute(PART_DICT, 'role', nil)
        values << ent.definition.get_attribute(DICT, 'role', nil)
      end
      values.compact.map(&:to_s).find { |v| !v.empty? }.to_s
    rescue StandardError
      ''
    end

    def name_for(ent)
      n = ent.respond_to?(:name) ? ent.name.to_s : ''
      n = ent.definition.name.to_s if n.empty? && ent.is_a?(Sketchup::ComponentInstance)
      n.empty? ? 'Panel' : n
    end

    def panel_like?(ent)
      bb = local_bounds(ent)
      dims = [bb.width.to_f, bb.height.to_f, bb.depth.to_f].map { |v| v.to_mm.abs }
      return false if dims.any? { |v| v < 0.5 }
      s = dims.sort
      s[0] <= 60.0 && s[1] >= 80.0 && s[2] >= 80.0
    rescue StandardError
      false
    end

    def recursive_front_candidates(root)
      out = []
      root_inv = root.transformation.inverse rescue Geom::Transformation.new
      walk = nil
      walk = lambda do |container, parent_tr|
        child_entities(container).each do |e|
          next unless e.is_a?(Sketchup::Group) || e.is_a?(Sketchup::ComponentInstance)
          tr = parent_tr * e.transformation
          role = role_for(e)
          nm = name_for(e)
          if (role =~ FRONT_ROLE_RE || nm =~ FRONT_ROLE_RE) && panel_like?(e)
            center_world = local_bounds(e).center.transform(tr)
            center_root = center_world.transform(root_inv)
            out << { entity: e, role: role, name: nm, center_x: center_root.x }
          end
          walk.call(e, tr)
        end
      end
      walk.call(root, root.transformation)
      out
    rescue StandardError
      []
    end

    def resolve_front_target(root, side)
      candidates = recursive_front_candidates(root)
      unless candidates.empty?
        chosen = side.to_s.include?('left') ? candidates.min_by { |h| h[:center_x] } : candidates.max_by { |h| h[:center_x] }
        return [chosen[:entity], 'AUTO_FRONT', chosen[:name]]
      end
      return [root, 'SELECTED_PANEL', name_for(root)] if panel_like?(root)
      raise 'Nuk po e gjej frontin pa rrezikuar korpusin. Selekto direkt frontin/derën dhe provo përsëri.'
    end

    def resolve_rounded_target(root)
      return [root, 'SELECTED_SOLID', name_for(root)] if raw_geometry?(root)
      raise 'Për KTHESËN 3D selekto direkt komponentin/grupin që ka gjeometri të vetën (jo komplet korpusin me shumë nën-komponentë). Kjo mbron korpusin nga dëmtimi.'
    end

    def panel_info(ent)
      bb = local_bounds(ent)
      dims = [bb.width.to_f, bb.height.to_f, bb.depth.to_f]
      wa = dims.each_with_index.min_by { |d, _i| d }[1]
      planar = [0, 1, 2] - [wa]
      # Prefer local Z as vertical when it is one of the panel axes.
      va = planar.include?(2) ? 2 : planar.max_by { |a| dims[a] }
      ua = (planar - [va]).first
      {
        'name' => name_for(ent), 'u_mm' => dims[ua].to_mm.round(2), 'v_mm' => dims[va].to_mm.round(2),
        'thickness_mm' => dims[wa].to_mm.round(2), 'u_axis' => ua, 'v_axis' => va, 'w_axis' => wa
      }
    end

    def solid_info(ent)
      bb = local_bounds(ent)
      dims = [bb.width.to_f, bb.height.to_f, bb.depth.to_f]
      ha = (dims[2].to_mm.abs >= 10.0 ? 2 : dims.each_with_index.max_by { |d, _i| d }[1])
      pa = [0, 1, 2] - [ha]
      {
        'name' => name_for(ent), 'a_mm' => dims[pa[0]].to_mm.round(2), 'b_mm' => dims[pa[1]].to_mm.round(2),
        'height_mm' => dims[ha].to_mm.round(2), 'a_axis' => pa[0], 'b_axis' => pa[1], 'h_axis' => ha
      }
    end

    def root_info(root)
      bb = local_bounds(root)
      {
        'name' => name_for(root), 'root_w_mm' => bb.width.to_mm.round(2), 'root_h_mm' => bb.height.to_mm.round(2),
        'root_d_mm' => bb.depth.to_mm.round(2), 'front_count' => recursive_front_candidates(root).length,
        'raw_geometry' => raw_geometry?(root)
      }
    end

    def refresh_dialog
      e = selected_container
      @dialog.execute_script("window.setRootInfo(#{JSON.generate(root_info(e))});") if e && @dialog
    rescue StandardError
      nil
    end

    def dialog_html(info)
      d = JSON.generate(info)
      <<~HTML
      <!doctype html><html lang="sq"><head><meta charset="utf-8"><style>
      :root{--bg:#0c1420;--card:#172333;--card2:#1d2b3d;--line:#34475e;--txt:#f4f7fa;--muted:#9daebe;--gold:#d5a243;--gold2:#f0c568;--blue:#244e78;--ok:#70d49a}
      *{box-sizing:border-box}body{margin:0;background:linear-gradient(180deg,#0a111b,#111c2b);color:var(--txt);font:14px "Segoe UI",Arial,sans-serif}.head{padding:17px 20px;background:#111b29;border-bottom:1px solid var(--line);display:flex;gap:14px;align-items:center}.logo{width:50px;height:50px;border:1px solid #6c5732;border-radius:12px;display:grid;place-items:center;background:#151f2c}.logo svg{width:38px}.head h1{font-size:20px;margin:0 0 3px}.sub{color:var(--muted);font-size:12px}.wrap{padding:15px}.card{background:linear-gradient(180deg,var(--card2),var(--card));border:1px solid var(--line);border-radius:12px;padding:14px;margin-bottom:12px;box-shadow:0 8px 24px #0003}.title{font-weight:800;margin-bottom:10px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:9px}.metric{background:#101a27;border:1px solid #2d4056;padding:9px;border-radius:9px;color:var(--muted);font-size:11px}.metric b{display:block;color:#fff;font-size:15px;margin-top:3px}.modegrid{display:grid;grid-template-columns:1fr 1fr;gap:9px}.mode{padding:12px;border-radius:10px;border:1px solid #3c5069;background:#111c2a;color:#dfe8f0;text-align:left;cursor:pointer}.mode.active{border-color:var(--gold);box-shadow:0 0 0 1px #d5a24355 inset;background:#202a34}.mode b{display:block;color:#fff;margin-bottom:4px}.mode small{color:#9eb0c2}.safe{border-left:3px solid var(--ok);padding-left:10px;color:#cee9d9;line-height:1.45}label{display:block;color:#c8d3de;margin:9px 0 6px;font-weight:650}input,select{width:100%;padding:10px 12px;border-radius:8px;border:1px solid #43566e;background:#0e1824;color:white;outline:none}.presets{display:flex;gap:7px;flex-wrap:wrap;margin-top:8px}.presets button{background:#26374b;color:#fff;border:1px solid #3b4d63;padding:7px 10px;border-radius:8px;cursor:pointer}.actions{display:grid;grid-template-columns:1fr 1fr;gap:10px}.btn{padding:12px;border-radius:9px;font-weight:800;cursor:pointer}.primary{border:0;background:linear-gradient(180deg,#e2b14f,#c98e2f);color:#19140b}.secondary{background:#173e64;border:1px solid #315f8b;color:#fff}.status{margin-top:9px;min-height:18px;color:var(--ok);font-size:12px}.hidden{display:none}.hint{font-size:12px;color:#aebdca;line-height:1.45;margin-top:8px}
      </style></head><body>
      <div class="head"><div class="logo"><svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg"><path d="M10 13h25c11 0 19 8 19 19v19" fill="none" stroke="#d9a441" stroke-width="5"/><path d="M11 20h22c8 0 14 6 14 14v17" fill="none" stroke="#f0c568" stroke-width="4"/><path d="M10 52h44" stroke="#8fa5ba" stroke-width="4" stroke-linecap="round"/></svg></div><div><h1>AJ Radius Panel PRO</h1><div class="sub">Radius Cepi + Korpus Radius SAFE • Shop Drawing A3/A4 • v1.3.8</div></div></div>
      <div class="wrap">
       <div class="card"><div class="title">Objekti i selektuar</div><div class="grid"><div class="metric">X<b id="rw">-</b></div><div class="metric">Y<b id="rh">-</b></div><div class="metric">Z<b id="rd">-</b></div><div class="metric">FRONTE<b id="fc">-</b></div></div><div class="hint" id="nm">-</div></div>
       <div class="card"><div class="title">Lloji i kthesës</div><div class="modegrid"><button class="mode active" id="mCorner" onclick="setMode('corner')"><b>1. Radius Cepi</b><small>Si foto 1 — radius në cepin e frontit.</small></button><button class="mode" id="mVertical" onclick="setMode('vertical')"><b>2. Korpus Radius 3D</b><small>Si foto 2/3 — ruan korpusin dhe lakon vetëm pjesët e zgjedhura.</small></button></div></div>
       <div class="card"><div class="safe"><b>SAFE GEOMETRY.</b> Korpusi nuk rindërtohet. Sistemi prek vetëm FRONTIN + TAVANIN + FUNDIN + ANËSOREN që zgjedh ti; raftet, shpina, ndarjet, mekanizmat dhe pjesët tjera mbesin identike.</div></div>
       <div class="card"><div class="title">Parametrat</div><label>Radiusi R (mm)</label><input id="radius" type="number" min="1" step="1" value="100"><div class="presets"><button onclick="setR(50)">R50</button><button onclick="setR(100)">R100</button><button onclick="setR(150)">R150</button><button onclick="setR(200)">R200</button><button onclick="setR(300)">R300</button></div>
        <div id="cornerBox"><label>Cepi i frontit</label><select id="corner"><option value="bottom_right">Djathtas poshtë</option><option value="bottom_left">Majtas poshtë</option><option value="top_right">Djathtas sipër</option><option value="top_left">Majtas sipër</option></select></div>
        <div id="verticalBox" class="hidden"><label>Ana e korpusit radius</label><select id="vcorner"><option value="front_right">Djathtas përpara</option><option value="front_left">Majtas përpara</option><option value="back_right">Djathtas mbrapa</option><option value="back_left">Majtas mbrapa</option></select>
        <label>Varianti i radiusit</label><select id="radiusVariant" onchange="variantChanged()"><option value="curved_front" selected>Radius komplet — front i lakuar</option><option value="fixed_side_square_front">Radius FIX — anësore e kthyer, dyert katrore</option></select>
        <label>Paketa e pjesëve</label><select id="radiusPackage"><option value="full" selected>FULL SAFE — Front + Tavan + Fund + Anësore</option><option value="front_tb">Front + Tavan + Fund</option><option value="front_only">Vetëm fronti i lakuar</option><option value="tb_only">Vetëm Tavan + Fund</option></select>
        <label>Hapësira Derë ↔ Anësore</label><input id="frontGap" type="number" value="4" readonly><div class="hint">Standard i kyçur: <b>4.0 mm</b>. Sistemi e mban këtë luftë reale në pikën e takimit të frontit me anësoren.</div>
        <label style="display:flex;gap:8px;align-items:center"><input id="radiusTop" type="checkbox" checked style="width:auto"> Tavanin me të njëjtin radius dhe të njëjtën qendër</label>
        <label style="display:flex;gap:8px;align-items:center"><input id="radiusBottom" type="checkbox" checked style="width:auto"> Fundin me të njëjtin radius dhe të njëjtën qendër</label>
        <label style="display:flex;gap:8px;align-items:center"><input id="radiusShelves" type="checkbox" checked style="width:auto"> Radius edhe raftet e brendshme</label>
        <label style="display:flex;gap:8px;align-items:center"><input id="radiusTraverses" type="checkbox" checked style="width:auto"> Lako vetëm traversën e përparme (traversa mbrapa mbetet e drejtë)</label>
        <label style="display:flex;gap:8px;align-items:center"><input id="reportDoorDetail" type="checkbox" checked style="width:auto"> Në raport shfaq detajin e derës në kënd + gjatësinë e zhvilluar</label>
        <label>Detaji i planit teknik</label><select id="reportDetail"><option value="industrial" selected>Industrial — komplet me detaje të frontit</option><option value="production">Production — dimensione + lista pjesëve</option><option value="compact">Compact — pamjet kryesore</option></select>
        <div id="fixedBox" class="hidden"><label>Kthimi i anësores pas radiusit (mm)</label><input id="sideReturn" type="number" min="0" step="1" value="0"><label>Paketa Radius FIX</label><select id="fixedPackage"><option value="side_only">Vetëm anësorja e kthyer — dyert/tavan/fund katror</option><option value="side_tb" selected>Anësore + Tavan + Fund — dyert katrore</option><option value="side_tb_shelves">Anësore + Tavan + Fund + Rafte — dyert katrore</option></select><div class="hint">Në Radius FIX, dera/fronti mbetet 100% katror. Anësorja lakohet sipas R dhe mund të vazhdojë drejt në front për aq mm sa cakton këtu. Tavan/Fund/Rafte ndryshohen vetëm sipas paketës që zgjedh.</div></div>
        <label>Profili i kthesës</label><select id="radiusProfile"><option value="quarter" selected>90° Quarter Radius</option><option value="soft">Soft Radius — më shumë segmente</option><option value="production">Production Radius — segmentim standard</option></select>
        <label>Formati i planit teknik</label><select id="paper"><option value="A3" selected>A3 Landscape — Shop Drawing</option><option value="A4">A4 Landscape</option></select>
        <div class="hint"><b>NON-DESTRUCTIVE:</b> dera mbetet FRONT me të njëjtin material/rol; pjesa e drejtë ruhet dhe fronti zgjatet me gjatësinë e nevojshme të harkut. Tavani/Fundi marrin radiusin real; anësorja shkurtohet deri te tangjenta. Pjesët tjera nuk preken.</div></div>
       </div>
       <div class="card"><div class="actions"><button class="btn primary" onclick="applyNow()">APLIKO KTHESËN</button><button class="btn secondary" onclick="technical()">PAMJA TEKNIKE</button></div><div class="status" id="status"></div></div>
      </div>
      <script>
      let root=#{d}, mode='corner'; const $=id=>document.getElementById(id);
      function mm(v){return (v==null?'-':Number(v).toFixed(1)+' mm')}
      function setRootInfo(i){root=i||root; $('rw').textContent=mm(root.root_w_mm);$('rh').textContent=mm(root.root_h_mm);$('rd').textContent=mm(root.root_d_mm);$('fc').textContent=root.front_count||0;$('nm').textContent=(root.name||'-')+(root.raw_geometry?' • gjeometri direkte OK':' • assembly/nën-komponentë');}
      function setMode(m){mode=m;$('mCorner').classList.toggle('active',m==='corner');$('mVertical').classList.toggle('active',m==='vertical');$('cornerBox').classList.toggle('hidden',m!=='corner');$('verticalBox').classList.toggle('hidden',m!=='vertical');}
      function setR(v){$('radius').value=v}
      function variantChanged(){const fixed=$('radiusVariant').value==='fixed_side_square_front';$('fixedBox').classList.toggle('hidden',!fixed);$('radiusPackage').disabled=fixed;}
      function payload(){return {mode:mode,radius_mm:Number($('radius').value||0),corner:$('corner').value,vertical_corner:$('vcorner').value,radius_variant:$('radiusVariant')?$('radiusVariant').value:'curved_front',radius_package:$('radiusPackage')?$('radiusPackage').value:'full',front_gap_mm:Number($('frontGap')?$('frontGap').value:4),radius_top:$('radiusTop')?$('radiusTop').checked:true,radius_bottom:$('radiusBottom')?$('radiusBottom').checked:true,radius_shelves:$('radiusShelves')?$('radiusShelves').checked:true,radius_traverses:$('radiusTraverses')?$('radiusTraverses').checked:true,report_door_detail:$('reportDoorDetail')?$('reportDoorDetail').checked:true,report_detail:$('reportDetail')?$('reportDetail').value:'industrial',side_return_mm:Number($('sideReturn')?$('sideReturn').value:0),fixed_package:$('fixedPackage')?$('fixedPackage').value:'side_tb',radius_profile:$('radiusProfile')?$('radiusProfile').value:'quarter',paper:$('paper')?$('paper').value:'A3'}}
      function applyNow(){$('status').textContent='Duke krijuar gjeometrinë…';sketchup.apply(JSON.stringify(payload()));setTimeout(()=>{$('status').textContent='U aplikua.'},350)}
      function technical(){$('status').textContent='Duke gjeneruar pamjen teknike…';sketchup.technical(JSON.stringify(payload()));setTimeout(()=>{$('status').textContent='Raporti teknik u hap.'},350)}
      setRootInfo(root);variantChanged();
      </script></body></html>
      HTML
    end

    def apply_operation(opts)
      opts['mode'].to_s == 'vertical' ? apply_vertical_round(opts) : apply_corner_radius(opts)
    end

    def apply_corner_radius(opts)
      m = Sketchup.active_model
      root = selected_container
      raise 'Selekto vetëm një korpus, Group ose Component.' unless root
      r = opts['radius_mm'].to_f
      raise 'Radiusi duhet të jetë > 0 mm.' if r <= 0
      corner = opts['corner'].to_s
      target, target_mode, target_name = resolve_front_target(root, corner)
      i = panel_info(target)
      mx = [i['u_mm'], i['v_mm']].min / 2.0
      raise "Radiusi maksimal për këtë front është #{mx.round(2)} mm." if r > mx + 0.001

      m.start_operation('AJ Radius Panel PRO — Corner Front', true)
      begin
        bb = local_bounds(target); mat = target.material; ents = editable_entities(target)
        erase_raw_geometry_only!(ents)
        build_panel_corner_solid(ents, bb, i, r.mm, corner)
        target.material = mat if mat
        store_meta([target, root], 'CORNER_RADIUS_FRONT', r, corner, target_mode, target_name, i)
        remember_root(root, opts)
        m.commit_operation
        refresh_dialog
      rescue
        m.abort_operation
        raise
      end
    end

    def apply_vertical_round(opts)
      m = Sketchup.active_model
      root = selected_container
      raise 'Selekto komplet korpusin, Group ose Component.' unless root
      r = opts['radius_mm'].to_f
      raise 'Radiusi duhet të jetë > 0 mm.' if r <= 0
      corner = opts['vertical_corner'].to_s
      package = (opts['radius_package'] || 'full').to_s
      variant = (opts['radius_variant'] || 'curved_front').to_s
      front_gap = 4.0 # production rule: exact 4 mm clearance
      radius_top = opts.key?('radius_top') ? !!opts['radius_top'] : true
      radius_bottom = opts.key?('radius_bottom') ? !!opts['radius_bottom'] : true
      radius_shelves = opts.key?('radius_shelves') ? !!opts['radius_shelves'] : true
      radius_traverses = opts.key?('radius_traverses') ? !!opts['radius_traverses'] : true
      side_return = [opts.fetch('side_return_mm',0).to_f,0.0].max
      fixed_package = (opts['fixed_package'] || 'side_tb').to_s
      profile = (opts['radius_profile'] || 'quarter').to_s

      # Component instances can be reused in several places. Make only the selected
      # cabinet unique so no other cabinet in the project is ever changed.
      root.make_unique if root.is_a?(Sketchup::ComponentInstance)
      i = solid_info(root)
      mx = [i['a_mm'], i['b_mm']].min
      raise "Radiusi maksimal për këtë korpus është #{mx.round(2)} mm." if r > mx + 0.001
      raise 'Radiusi është shumë i vogël për një kthesë reale.' if r < 10.0

      m.start_operation('AJ Radius Cabinet PRO — SAFE selective radius', true)
      begin
        result = apply_radius_to_existing_cabinet(root, r, corner, package, profile, variant, front_gap, radius_shelves, side_return, fixed_package, radius_traverses, radius_top, radius_bottom)
        store_meta([root], 'SAFE_RADIUS_CABINET', r, corner, 'IN_PLACE_SELECTIVE', name_for(root), solid_info(root))
        root.set_attribute(DICT, 'radius_package', package)
        root.set_attribute(DICT, 'radius_profile', profile)
        root.set_attribute(DICT, 'radius_variant', variant)
        root.set_attribute(DICT, 'front_gap_mm', front_gap)
        root.set_attribute(DICT, 'radius_top', radius_top)
        root.set_attribute(DICT, 'radius_bottom', radius_bottom)
        root.set_attribute(DICT, 'radius_shelves', radius_shelves)
        root.set_attribute(DICT, 'radius_traverses', radius_traverses)
        root.set_attribute(DICT, 'gap_rule', 'EXACT_4MM_FROM_CURVE_END_TO_SIDE_START')
        root.set_attribute(DICT, 'report_detail', (opts['report_detail'] || 'industrial').to_s)
        root.set_attribute(DICT, 'side_return_mm', side_return)
        root.set_attribute(DICT, 'fixed_package', fixed_package)
        root.set_attribute(DICT, 'modified_parts_json', JSON.generate(result))
        root.set_attribute(DICT, 'version', VERSION)
        m.selection.clear
        m.selection.add(root)
        remember_root(root, opts)
        m.commit_operation
        refresh_dialog
        UI.messagebox("Radiusi u aplikua PA rindërtuar korpusin.\n\nPjesët e ndryshuara: #{result['changed'].join(', ')}\nPjesët tjera mbetën identike.\n\nUndo e kthen operacionin komplet.")
      rescue
        m.abort_operation
        raise
      end
    end

    def root_relative_transform(root, chain)
      tr = Geom::Transformation.new
      chain.each { |e| tr = tr * e.transformation }
      tr
    end

    def bbox_points(bb)
      mn, mx = bb.min, bb.max
      [
        [mn.x,mn.y,mn.z],[mx.x,mn.y,mn.z],[mx.x,mx.y,mn.z],[mn.x,mx.y,mn.z],
        [mn.x,mn.y,mx.z],[mx.x,mn.y,mx.z],[mx.x,mx.y,mx.z],[mn.x,mx.y,mx.z]
      ].map { |a| Geom::Point3d.new(*a) }
    end

    def bounds_in_root(ent, tr_root)
      pts = bbox_points(local_bounds(ent)).map { |p| p.transform(tr_root) }
      xs=pts.map(&:x); ys=pts.map(&:y); zs=pts.map(&:z)
      { x0:xs.min, x1:xs.max, y0:ys.min, y1:ys.max, z0:zs.min, z1:zs.max,
        cx:(xs.min+xs.max)/2.0, cy:(ys.min+ys.max)/2.0, cz:(zs.min+zs.max)/2.0 }
    end

    def recursive_parts(root)
      out=[]
      walk=nil
      walk=lambda do |container, tr_root, depth|
        child_entities(container).each do |e|
          next unless e.is_a?(Sketchup::Group) || e.is_a?(Sketchup::ComponentInstance)
          tr = tr_root * e.transformation
          begin
            bb = bounds_in_root(e,tr)
            dims=[bb[:x1]-bb[:x0],bb[:y1]-bb[:y0],bb[:z1]-bb[:z0]].map{|v|v.to_mm.abs}
            out << {entity:e, parent:container, tr:tr, bounds:bb, dims:dims, role:role_for(e), name:name_for(e), depth:depth} if dims.count{|v|v>0.5}==3
          rescue StandardError
          end
          walk.call(e,tr,depth+1)
        end
      end
      walk.call(root,Geom::Transformation.new,0)
      out
    end

    def structural_role_text(h)
      "#{h[:role]} #{h[:name]}".downcase
    end

    def flat_panel_score(h)
      d=h[:dims].sort
      return 0 if d[0] < 0.5 || d[0] > 60.0
      return 0 if d[1] < 70.0 || d[2] < 70.0
      1.0 / [d[0],1.0].max
    end

    def thin_axis(h)
      h[:dims].each_with_index.min_by { |v,_i| v }[1]
    end

    def choose_parts_for_radius(root, corner)
      parts=recursive_parts(root).select { |h| flat_panel_score(h)>0 }
      rb=local_bounds(root)
      rx0,rx1,ry0,ry1,rz0,rz1=rb.min.x,rb.max.x,rb.min.y,rb.max.y,rb.min.z,rb.max.z
      right=corner.include?('right'); front=corner.include?('front')
      side_x=right ? rx1 : rx0
      front_y=front ? ry0 : ry1

      # In root coordinates: front panels are thin in Y, side panels in X,
      # top/bottom in Z. Roles/names are preferred but orientation protects us
      # from accidentally deleting the wrong part when names are generic.
      front_pool=parts.select{|h| thin_axis(h)==1}
      named_front=front_pool.select{|h| structural_role_text(h)=~/(front|door|der[eë]|drawerfront|sirtar.*front)/}
      front_pool=named_front unless named_front.empty?
      front_pool=front_pool.sort_by{|h|(h[:bounds][:cy]-front_y).abs}.first(12)
      front_part = front_pool.empty? ? nil : (right ? front_pool.max_by{|h|h[:bounds][:cx]} : front_pool.min_by{|h|h[:bounds][:cx]})

      horiz=parts.select{|h|thin_axis(h)==2}
      named_top=horiz.select{|h|structural_role_text(h)=~/(^|\s)(top|tavan)/}
      named_bottom=horiz.select{|h|structural_role_text(h)=~/(bottom|fund)/}
      top_pool=named_top.empty? ? horiz : named_top
      bottom_pool=named_bottom.empty? ? horiz : named_bottom
      top_part=top_pool.min_by{|h|(h[:bounds][:z1]-rz1).abs}
      bottom_part=bottom_pool.min_by{|h|(h[:bounds][:z0]-rz0).abs}

      vertical_side=parts.select{|h|thin_axis(h)==0}
      side_re=right ? /(right|djatht|ana.*djatht|side.?r)/ : /(left|majt|ana.*majt|side.?l)/
      named_side=vertical_side.select{|h|structural_role_text(h)=~side_re}
      side_pool=named_side.empty? ? vertical_side : named_side
      side_part=side_pool.min_by{|h|(h[:bounds][:cx]-side_x).abs}

      named_shelves=horiz.select{|h|structural_role_text(h)=~/(shelf|raft|polic|police)/}
      interior_horiz=horiz.reject{|h|h.equal?(top_part)||h.equal?(bottom_part)}.select do |h|
        z=h[:bounds][:cz]
        broad=(h[:dims][0] > (rx1-rx0).to_mm.abs*0.30 && h[:dims][1] > (ry1-ry0).to_mm.abs*0.30)
        z > rz0+10.mm && z < rz1-10.mm && broad
      end
      shelves=(named_shelves+interior_horiz).uniq{|h|h[:entity].object_id}

      # Front/top traverses (rails) are horizontal panels/strips close to the
      # selected front plane. When the cabinet receives a radius these must
      # follow the same corner, otherwise a straight residual line remains
      # visible over the curved front. Names are preferred, but geometry also
      # detects narrow horizontal strips used by older AJ cabinet models.
      traverse_named=horiz.select{|h|structural_role_text(h)=~/(travers|rail|cross|shirit|lidh[eë]s|front.?rail)/}
      traverse_geom=horiz.reject{|h|h.equal?(top_part)||h.equal?(bottom_part)||shelves.include?(h)}.select do |h|
        dx=h[:dims][0].to_f; dy=h[:dims][1].to_f
        strip=[dx,dy].min <= 220.0 && [dx,dy].max >= 180.0
        strip
      end
      traverse_all=(traverse_named+traverse_geom).uniq{|h|h[:entity].object_id}
      # Only the traverse on the SAME side as the selected radius is curved.
      # The opposite/rear traverse is deliberately left 100% straight.
      target_plane = front ? ry0 : ry1
      opposite_plane = front ? ry1 : ry0
      target_traverses=traverse_all.select do |h|
        (h[:bounds][:cy]-target_plane).abs <= (h[:bounds][:cy]-opposite_plane).abs
      end
      opposite_traverses=traverse_all - target_traverses

      {front:front_part,top:top_part,bottom:bottom_part,side:side_part,shelves:shelves,
       traverses:target_traverses,rear_traverses:opposite_traverses, all:parts}
    end

    def attribute_snapshot(ent)
      out={}
      (ent.attribute_dictionaries || []).each do |d|
        h={}; d.each_pair{|k,v|h[k]=v}; out[d.name]=h
      end
      out
    rescue StandardError
      {}
    end

    def restore_attributes(ent, snap)
      snap.each{|dn,h|h.each{|k,v|ent.set_attribute(dn,k,v)}}
    rescue StandardError
      nil
    end

    def replace_with_root_group(root, part, name)
      raise "Nuk u gjet pjesa #{name}." unless part && part[:entity] && part[:entity].valid?
      old=part[:entity]; mat=old.material; layer=old.layer rescue nil; snap=attribute_snapshot(old); old_name=name_for(old)
      old.erase!
      g=child_entities(root).add_group
      g.name=old_name.empty? ? name : old_name
      g.material=mat if mat
      g.layer=layer if layer
      restore_attributes(g,snap)
      [g,part[:bounds],mat,snap]
    end

    def desired_corner_point(root, corner)
      bb=local_bounds(root)
      x=corner.include?('right') ? bb.max.x : bb.min.x
      y=corner.include?('front') ? bb.min.y : bb.max.y
      Geom::Point3d.new(x,y,(bb.min.z+bb.max.z)/2.0)
    end

    def radius_reference(root, parts, corner, gap_mm=4.0)
      rb=local_bounds(root)
      right=corner.include?('right'); front=corner.include?('front')
      fp=parts[:front]
      sp=parts[:side]
      # The front plane must come from the ACTUAL front, not from the cabinet
      # bounding box. This is what removes the 18/20 mm false gap seen when the
      # front has an overlay/reveal relative to the carcass.
      front_plane = if fp
        front ? fp[:bounds][:y0] : fp[:bounds][:y1]
      else
        front ? rb.min.y : rb.max.y
      end
      # Use the outer face of the real side panel as the arc endpoint.
      side_plane = if sp
        right ? sp[:bounds][:x1] : sp[:bounds][:x0]
      else
        right ? rb.max.x : rb.min.x
      end
      {
        front_plane: front_plane,
        side_plane: side_plane,
        gap: [gap_mm.to_f,0.0].max.mm,
        right: right,
        front: front
      }
    end

    def shared_radius_polygon(b, r_mm, corner, ref)
      r=r_mm.mm
      x0,x1,y0,y1=b.values_at(:x0,:x1,:y0,:y1)
      right=ref[:right]; front=ref[:front]
      sx=[[ref[:side_plane],x0].max,x1].min
      fy=[[ref[:front_plane],y0].max,y1].min
      # For front corners, trim everything to the true front plane so top,
      # bottom, shelves and traverses all share the SAME tangency line as the
      # curved door. Back corners are mirrored.
      if front && right
        cx=sx-r; cy=fy+r
        tx=cx; ty=fy
        arc=(1..SEGMENTS).map{|k|a=(-90.0+90.0*k.to_f/SEGMENTS)*Math::PI/180.0;[cx+Math.cos(a)*r,cy+Math.sin(a)*r]}
        [[x0,fy],[tx,ty]]+arc+[[sx,y1],[x0,y1]]
      elsif front && !right
        cx=sx+r; cy=fy+r
        arc=(0..SEGMENTS).map{|k|a=(-180.0+90.0*k.to_f/SEGMENTS)*Math::PI/180.0;[cx+Math.cos(a)*r,cy+Math.sin(a)*r]}
        arc+[[x1,fy],[x1,y1],[sx,y1]]
      elsif !front && right
        fy=[[ref[:front_plane],y0].max,y1].min
        cx=sx-r; cy=fy-r
        arc=(0..SEGMENTS).map{|k|a=(90.0-90.0*k.to_f/SEGMENTS)*Math::PI/180.0;[cx+Math.cos(a)*r,cy+Math.sin(a)*r]}
        [[x0,y0],[sx,y0]]+arc+[[cx,fy],[x0,fy]]
      else
        cx=sx+r; cy=fy-r
        arc=(0..SEGMENTS).map{|k|a=(90.0+90.0*k.to_f/SEGMENTS)*Math::PI/180.0;[cx+Math.cos(a)*r,cy+Math.sin(a)*r]}
        [[x0,y0],[x1,y0],[x1,fy],[cx,fy]]+arc
      end
    end

    def add_shared_radius_slab_to_group(g,b,r_mm,corner,ref)
      pts=shared_radius_polygon(b,r_mm,corner,ref).map{|x,y|Geom::Point3d.new(x,y,b[:z0])}
      f=g.entities.add_face(pts); raise 'Nuk u krijua paneli horizontal me radius të përbashkët.' unless f
      f.reverse! if f.normal.z<0
      f.pushpull(b[:z1]-b[:z0])
      soften_curves(g.entities)
      g.set_attribute(DICT,'curve_reference','SHARED_FRONT_SIDE_TANGENCY')
      g.set_attribute(DICT,'reference_front_plane_mm',ref[:front_plane].to_mm.round(3))
      g.set_attribute(DICT,'reference_side_plane_mm',ref[:side_plane].to_mm.round(3))
    end

    # Front traverse / rail: build a clean concentric curved STRIP, not a
    # rounded full slab. This prevents self-crossing polygons and the two
    # long residual lines/tails that appeared when a narrow traverse was
    # forced through shared_radius_polygon. The opposite/rear traverse is
    # never passed here and therefore remains straight.
    def add_curved_front_traverse_to_group(g,b,r_mm,corner,ref)
      r=r_mm.mm
      x0,x1,y0,y1,z0,z1=b.values_at(:x0,:x1,:y0,:y1,:z0,:z1)
      right=ref[:right]; front=ref[:front]
      side_x=ref[:side_plane]; front_y=ref[:front_plane]
      cx=right ? side_x-r : side_x+r
      cy=front ? front_y+r : front_y-r

      if front
        y_outer=[y0,y1].min; y_inner=[y0,y1].max
        o_outer=(y_outer-front_y).abs
        o_inner=(y_inner-front_y).abs
      else
        y_outer=[y0,y1].max; y_inner=[y0,y1].min
        o_outer=(front_y-y_outer).abs
        o_inner=(front_y-y_inner).abs
      end
      ro=[r-o_outer,1.mm].max
      ri=[r-o_inner,0.5.mm].max
      raise 'Traversa është tepër e thellë për radiusin e zgjedhur.' if ri <= 0.5.mm

      segs=SEGMENTS
      if front && right
        ao0,ao1=-90.0,0.0
      elsif front && !right
        ao0,ao1=-90.0,-180.0
      elsif !front && right
        ao0,ao1=90.0,0.0
      else
        ao0,ao1=90.0,180.0
      end
      arc_o=(0..segs).map{|k|a=(ao0+(ao1-ao0)*k.to_f/segs)*Math::PI/180.0;[cx+Math.cos(a)*ro,cy+Math.sin(a)*ro]}
      arc_i=(0..segs).map{|k|a=(ao0+(ao1-ao0)*k.to_f/segs)*Math::PI/180.0;[cx+Math.cos(a)*ri,cy+Math.sin(a)*ri]}
      far_x=right ? x0 : x1
      tangent_x=cx
      if right
        outer=[[far_x,y_outer],[tangent_x,y_outer]]+arc_o.drop(1)
        inner=[[far_x,y_inner],[tangent_x,y_inner]]+arc_i.drop(1)
      else
        outer=arc_o+[[far_x,y_outer]]
        inner=arc_i+[[far_x,y_inner]]
      end
      poly=(outer+inner.reverse).map{|x,y|Geom::Point3d.new(x,y,z0)}
      f=g.entities.add_face(poly)
      raise 'Nuk u krijua traversa e përparme me radius.' unless f
      f.reverse! if f.normal.z<0
      f.pushpull(z1-z0)
      soften_curves(g.entities)
      g.set_attribute(DICT,'curve_reference','CONCENTRIC_WITH_FRONT_RADIUS')
      g.set_attribute(DICT,'traverse_position','FRONT_ONLY')
      g.set_attribute(DICT,'rear_traverse_rule','KEEP_STRAIGHT')
    end

    def soften_curves(ents)
      ents.grep(Sketchup::Edge).each do |edge|
        next unless edge.faces.length==2
        angle=edge.faces[0].normal.angle_between(edge.faces[1].normal) rescue Math::PI
        if angle < 18.degrees
          edge.soft=true; edge.smooth=true
        end
      end
    end

    def add_trimmed_side_to_group(g,b,r_mm,corner,ref,gap_mm=4.0)
      x0,x1,y0,y1,z0,z1=b.values_at(:x0,:x1,:y0,:y1,:z0,:z1)
      r=r_mm.mm; gap=[gap_mm.to_f,0.0].max.mm
      # Critical fix: the side starts 4 mm AFTER the actual end of the curved
      # front. Previously it was trimmed from the cabinet bbox, leaving a gap
      # equal to the front overlay (~18-20 mm).
      if corner.include?('front')
        curve_end_y=ref[:front_plane]+r
        y0=[[curve_end_y+gap,y0].max,y1-1.mm].min
      else
        curve_end_y=ref[:front_plane]-r
        y1=[[curve_end_y-gap,y1].min,y0+1.mm].max
      end
      f=g.entities.add_face([x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0])
      raise 'Nuk u krijua anësorja e shkurtuar.' unless f
      f.reverse! if f.normal.z<0
      f.pushpull(z1-z0)
      g.set_attribute(DICT,'front_side_gap_mm',gap_mm.to_f)
      g.set_attribute(DICT,'side_trim_reference','CURVE_END_PLUS_EXACT_GAP')
    end

    # Builds the selected front as ONE continuous panel. The straight section
    # keeps its original seam with the neighbouring door, while the other end
    # extends into the quarter arc. The arc terminates on the REAL side plane;
    # the side itself begins exactly 4 mm after that endpoint.
    def add_curved_front_to_group(g,root,b,r_mm,corner,thickness_mm,gap_mm=4.0,ref=nil)
      ref ||= {front_plane:(corner.include?('front') ? b[:y0] : b[:y1]), side_plane:(corner.include?('right') ? local_bounds(root).max.x : local_bounds(root).min.x), right:corner.include?('right'), front:corner.include?('front')}
      z0,z1=b[:z0],b[:z1]
      r=r_mm.mm
      t=[thickness_mm,1.0].max.mm
      segs=SEGMENTS
      right=ref[:right]; front=ref[:front]
      outer_y=ref[:front_plane]
      inner_y=front ? (outer_y+t) : (outer_y-t)
      side_x=ref[:side_plane]
      tangent_x=right ? side_x-r : side_x+r
      straight_far_x=right ? b[:x0] : b[:x1]
      cx=right ? side_x-r : side_x+r
      cy=front ? outer_y+r : outer_y-r
      if front && right
        a0,a1=-90.0,0.0
      elsif front && !right
        a0,a1=-90.0,-180.0
      elsif !front && right
        a0,a1=90.0,0.0
      else
        a0,a1=90.0,180.0
      end
      arc_outer=(0..segs).map{|k|a=(a0+(a1-a0)*k.to_f/segs)*Math::PI/180.0;[cx+Math.cos(a)*r,cy+Math.sin(a)*r]}
      ri=[r-t,1.mm].max
      arc_inner=(0..segs).map{|k|a=(a0+(a1-a0)*k.to_f/segs)*Math::PI/180.0;[cx+Math.cos(a)*ri,cy+Math.sin(a)*ri]}
      if right
        outer_path=[[straight_far_x,outer_y],[tangent_x,outer_y]]+arc_outer.drop(1)
        inner_path=[[straight_far_x,inner_y],[tangent_x,inner_y]]+arc_inner.drop(1)
      else
        outer_path=arc_outer+[[straight_far_x,outer_y]]
        inner_path=arc_inner+[[straight_far_x,inner_y]]
      end
      poly=(outer_path+inner_path.reverse).map{|x,y|Geom::Point3d.new(x,y,z0)}
      f=g.entities.add_face(poly); raise 'Nuk u krijua fronti i lakuar i vazhduar.' unless f
      f.reverse! if f.normal.z<0
      f.pushpull(z1-z0)
      soften_curves(g.entities)
      straight_projection=(right ? (tangent_x-straight_far_x).abs : (straight_far_x-tangent_x).abs).to_mm
      arc_outer_mm=Math::PI*r_mm/2.0
      developed_mm=straight_projection+arc_outer_mm
      original_projection=(b[:x1]-b[:x0]).to_mm.abs
      added_mm=developed_mm-original_projection
      g.set_attribute(PART_DICT,'role','Front')
      g.set_attribute(DICT,'part_type','CURVED_FRONT_CONTINUOUS')
      g.set_attribute(DICT,'radius_mm',r_mm)
      g.set_attribute(DICT,'thickness_mm',thickness_mm)
      g.set_attribute(DICT,'arc_length_mm',arc_outer_mm.round(3))
      g.set_attribute(DICT,'straight_projection_mm',straight_projection.round(3))
      front_height_mm=(z1-z0).to_mm.abs
      g.set_attribute(DICT,'developed_front_length_mm',developed_mm.round(3))
      g.set_attribute(DICT,'fabrication_blank_length_mm',developed_mm.round(3))
      g.set_attribute(DICT,'fabrication_blank_height_mm',front_height_mm.round(3))
      g.set_attribute(DICT,'fabrication_blank_total',"#{developed_mm.round(1)} x #{front_height_mm.round(1)} mm")
      g.set_attribute(DICT,'front_extension_mm',added_mm.round(3))
      g.set_attribute(DICT,'front_geometry_mode','STRAIGHT_PLUS_90_DEG_ARC')
      g.set_attribute(DICT,'front_side_gap_mm',gap_mm.to_f)
      g.set_attribute(DICT,'gap_geometry_rule','SIDE_START_EQUALS_CURVE_END_PLUS_4MM')
      g.set_attribute(DICT,'curve_end_y_mm',(front ? (outer_y+r) : (outer_y-r)).to_mm.round(3))
    end

    def add_fixed_curved_side_to_group(g,root,b,r_mm,corner,return_mm,thickness_mm)
      rb=local_bounds(root)
      x0,x1,y0,y1=rb.min.x,rb.max.x,rb.min.y,rb.max.y
      z0,z1=b[:z0],b[:z1]
      r=r_mm.mm
      t=[thickness_mm.to_f,1.0].max.mm
      ret=[return_mm.to_f,0.0].max.mm
      right=corner.include?('right'); front=corner.include?('front')
      x_side=right ? b[:x1] : b[:x0]
      y_face=front ? rb.min.y : rb.max.y
      far_y=front ? b[:y1] : b[:y0]
      if front && right
        cx=x_side-r; cy=y_face+r; a0=0.0; a1=-90.0
        outer=[[x_side,far_y],[x_side,cy]] + (1..SEGMENTS).map{|k|a=(a0+(a1-a0)*k.to_f/SEGMENTS)*Math::PI/180;[cx+Math.cos(a)*r,cy+Math.sin(a)*r]} + [[cx-ret,y_face]]
        ri=[r-t,1.mm].max; xi=x_side-t; cyi=y_face+r
        inner=[[xi,far_y],[xi,cyi]] + (1..SEGMENTS).map{|k|a=(a0+(a1-a0)*k.to_f/SEGMENTS)*Math::PI/180;[cx+Math.cos(a)*ri,cyi+Math.sin(a)*ri]} + [[cx-ret,y_face+t]]
      elsif front && !right
        cx=x_side+r; cy=y_face+r; a0=180.0; a1=270.0
        outer=[[x_side,far_y],[x_side,cy]] + (1..SEGMENTS).map{|k|a=(a0+(a1-a0)*k.to_f/SEGMENTS)*Math::PI/180;[cx+Math.cos(a)*r,cy+Math.sin(a)*r]} + [[cx+ret,y_face]]
        ri=[r-t,1.mm].max; xi=x_side+t; cyi=y_face+r
        inner=[[xi,far_y],[xi,cyi]] + (1..SEGMENTS).map{|k|a=(a0+(a1-a0)*k.to_f/SEGMENTS)*Math::PI/180;[cx+Math.cos(a)*ri,cyi+Math.sin(a)*ri]} + [[cx+ret,y_face+t]]
      else
        # Back corners: mirrored by using a temporary front-style contour in Y.
        cy=y_face-r
        if right
          cx=x_side-r; a0=0.0; a1=90.0
          outer=[[x_side,far_y],[x_side,cy]]+(1..SEGMENTS).map{|k|a=(a0+(a1-a0)*k.to_f/SEGMENTS)*Math::PI/180;[cx+Math.cos(a)*r,cy+Math.sin(a)*r]}+[[cx-ret,y_face]]
          ri=[r-t,1.mm].max; xi=x_side-t
          inner=[[xi,far_y],[xi,cy]]+(1..SEGMENTS).map{|k|a=(a0+(a1-a0)*k.to_f/SEGMENTS)*Math::PI/180;[cx+Math.cos(a)*ri,cy+Math.sin(a)*ri]}+[[cx-ret,y_face-t]]
        else
          cx=x_side+r; a0=180.0; a1=90.0
          outer=[[x_side,far_y],[x_side,cy]]+(1..SEGMENTS).map{|k|a=(a0+(a1-a0)*k.to_f/SEGMENTS)*Math::PI/180;[cx+Math.cos(a)*r,cy+Math.sin(a)*r]}+[[cx+ret,y_face]]
          ri=[r-t,1.mm].max; xi=x_side+t
          inner=[[xi,far_y],[xi,cy]]+(1..SEGMENTS).map{|k|a=(a0+(a1-a0)*k.to_f/SEGMENTS)*Math::PI/180;[cx+Math.cos(a)*ri,cy+Math.sin(a)*ri]}+[[cx+ret,y_face-t]]
        end
      end
      poly=(outer+inner.reverse).map{|x,y|Geom::Point3d.new(x,y,z0)}
      f=g.entities.add_face(poly); raise 'Nuk u krijua anësorja Radius FIX.' unless f
      f.reverse! if f.normal.z<0
      f.pushpull(z1-z0)
      soften_curves(g.entities)
      g.set_attribute(DICT,'part_type','SIDE_FIXED_RADIUS')
      g.set_attribute(DICT,'radius_mm',r_mm)
      g.set_attribute(DICT,'side_return_mm',return_mm.to_f)
      g.set_attribute(DICT,'doors_mode','SQUARE_UNCHANGED')
    end

    def apply_radius_to_existing_cabinet(root,r_mm,corner,package,profile,variant='curved_front',front_gap=4.0,radius_shelves=true,side_return=0.0,fixed_package='side_tb',radius_traverses=true,radius_top=true,radius_bottom=true)
      parts=choose_parts_for_radius(root,corner)
      changed=[]
      fixed=(variant=='fixed_side_square_front')
      need_front=!fixed && %w[full front_tb front_only].include?(package)
      need_tb=!fixed && %w[full front_tb tb_only].include?(package)
      need_side=fixed || (package=='full')
      raise 'Nuk u gjet fronti/dera e anës së zgjedhur. Emërtoje si Front/Door ose selekto një korpus AJ standard.' if need_front && !parts[:front]
      raise 'Nuk u gjet Tavani/Fundi i korpusit.' if need_tb && (!parts[:top] || !parts[:bottom])
      raise 'Nuk u gjet anësorja e korpusit.' if need_side && !parts[:side]
      ref=radius_reference(root,parts,corner,front_gap)

      if fixed
        sp=parts[:side]; th=sp[:dims].min
        g,b,=replace_with_root_group(root,sp,'Anësore Radius FIX')
        add_fixed_curved_side_to_group(g,root,b,r_mm,corner,side_return,th)
        g.set_attribute(PART_DICT,'role',corner.include?('right') ? 'SideRight' : 'SideLeft')
        changed << 'Anësore Radius FIX (dyert katrore)'
        if %w[side_tb side_tb_shelves].include?(fixed_package)
          [['Tavan',parts[:top]],['Fund',parts[:bottom]]].each do |label,p|
            next if label=='Tavan' && !radius_top
            next if label=='Fund' && !radius_bottom
            raise "Nuk u gjet #{label} për paketën Radius FIX." unless p
            gg,bb,=replace_with_root_group(root,p,label+' Radius FIX')
            add_shared_radius_slab_to_group(gg,bb,r_mm,corner,ref)
            gg.set_attribute(PART_DICT,'role',label=='Tavan' ? 'Top' : 'Bottom')
            gg.set_attribute(DICT,'part_type',label.upcase+'_RADIUS_FIX')
            gg.set_attribute(DICT,'radius_mm',r_mm)
            gg.set_attribute(DICT,'doors_mode','SQUARE_UNCHANGED')
            changed << label+' Radius FIX'
          end
        end
        if fixed_package=='side_tb_shelves'
          Array(parts[:shelves]).each_with_index do |p,idx|
            next unless p && p[:entity] && p[:entity].valid?
            gg,bb,=replace_with_root_group(root,p,"Raft Radius FIX #{idx+1}")
            add_shared_radius_slab_to_group(gg,bb,r_mm,corner,ref)
            gg.set_attribute(PART_DICT,'role','Shelf')
            gg.set_attribute(DICT,'part_type','SHELF_RADIUS_FIX')
            gg.set_attribute(DICT,'radius_mm',r_mm)
            gg.set_attribute(DICT,'doors_mode','SQUARE_UNCHANGED')
            changed << "Raft #{idx+1} Radius FIX"
          end
        end
      else
        if need_front
          fp=parts[:front]; th=fp[:dims].min
          g,b,=replace_with_root_group(root,fp,'Front Radius')
          add_curved_front_to_group(g,root,b,r_mm,corner,th,front_gap,ref)
          changed << "Front i lakuar (gap real #{front_gap.round(2)} mm)"
        end
        if need_tb
          [['Tavan',parts[:top]],['Fund',parts[:bottom]]].each do |label,p|
            next if label=='Tavan' && !radius_top
            next if label=='Fund' && !radius_bottom
            next unless p
            g,b,=replace_with_root_group(root,p,label+' Radius')
            add_shared_radius_slab_to_group(g,b,r_mm,corner,ref)
            g.set_attribute(PART_DICT,'role',label=='Tavan' ? 'Top' : 'Bottom')
            g.set_attribute(DICT,'part_type',label.upcase+'_RADIUS')
            g.set_attribute(DICT,'radius_mm',r_mm)
            changed << label+' me radius të përbashkët'
          end
        end
        if radius_shelves
          Array(parts[:shelves]).each_with_index do |p,idx|
            next unless p && p[:entity] && p[:entity].valid?
            g,b,=replace_with_root_group(root,p,"Raft Radius #{idx+1}")
            add_shared_radius_slab_to_group(g,b,r_mm,corner,ref)
            g.set_attribute(PART_DICT,'role','Shelf')
            g.set_attribute(DICT,'part_type','SHELF_RADIUS')
            g.set_attribute(DICT,'radius_mm',r_mm)
            changed << "Raft #{idx+1} me radius"
          end
        end
        if radius_traverses
          Array(parts[:traverses]).each_with_index do |p,idx|
            next unless p && p[:entity] && p[:entity].valid?
            g,b,=replace_with_root_group(root,p,"Traversë Radius #{idx+1}")
            add_curved_front_traverse_to_group(g,b,r_mm,corner,ref)
            g.set_attribute(PART_DICT,'role','Traverse')
            g.set_attribute(DICT,'part_type','TRAVERSE_RADIUS')
            g.set_attribute(DICT,'radius_mm',r_mm)
            g.set_attribute(DICT,'curve_reference','SAME_CENTER_AS_CURVED_FRONT')
            changed << "Traversë e përparme #{idx+1} me radius (traversa mbrapa mbetet drejt)"
          end
        end
        if need_side
          g,b,=replace_with_root_group(root,parts[:side],'Anësore Radius')
          add_trimmed_side_to_group(g,b,r_mm,corner,ref,front_gap)
          g.set_attribute(PART_DICT,'role',corner.include?('right') ? 'SideRight' : 'SideLeft')
          g.set_attribute(DICT,'part_type','SIDE_TANGENT_EXACT_GAP')
          g.set_attribute(DICT,'radius_mm',r_mm)
          changed << "Anësore deri në tangjentë + #{front_gap.round(2)} mm gap"
        end
      end
      {
        'changed'=>changed,'radius_mm'=>r_mm,'corner'=>corner,'package'=>package,'profile'=>profile,
        'arc_length_mm'=>(Math::PI*r_mm/2.0).round(3),'inner_arc_length_mm'=>(Math::PI*[r_mm-infer_thickness_mm(root),0].max/2.0).round(3),
        'chord_mm'=>(Math.sqrt(2)*r_mm).round(3),'variant'=>variant,'front_gap_mm'=>front_gap,
        'radius_top'=>radius_top,'radius_bottom'=>radius_bottom,'radius_shelves'=>radius_shelves,'radius_traverses'=>radius_traverses,
        'side_return_mm'=>side_return,'fixed_package'=>fixed_package,
        'reference_front_plane_mm'=>ref[:front_plane].to_mm.round(3),'reference_side_plane_mm'=>ref[:side_plane].to_mm.round(3),
        'gap_rule'=>'EXACT_4MM_AFTER_CURVE_ENDPOINT'
      }
    end

    def infer_thickness_mm(root)
      vals = []
      walk = nil
      walk = lambda do |container|
        child_entities(container).each do |e|
          next unless e.is_a?(Sketchup::Group) || e.is_a?(Sketchup::ComponentInstance)
          begin
            bb = local_bounds(e)
            ds = [bb.width.to_mm.abs, bb.height.to_mm.abs, bb.depth.to_mm.abs].sort
            vals << ds[0] if ds[0] >= 8.0 && ds[0] <= 40.0 && ds[1] >= 80.0
          rescue StandardError
          end
          walk.call(e)
        end
      end
      walk.call(root)
      return 18.0 if vals.empty?
      vals.sort[vals.length / 2].round(2)
    rescue StandardError
      18.0
    end

    def add_box(ents, xmin, ymin, zmin, xmax, ymax, zmax, name)
      return nil if xmax <= xmin || ymax <= ymin || zmax <= zmin
      g = ents.add_group
      g.name = name
      e = g.entities
      f = e.add_face(
        [xmin,ymin,zmin], [xmax,ymin,zmin], [xmax,ymax,zmin], [xmin,ymax,zmin]
      )
      raise "Nuk u krijua pjesa #{name}." unless f
      f.reverse! if f.normal.z < 0
      f.pushpull(zmax-zmin)
      g.set_attribute(PART_DICT, 'role', name)
      g.set_attribute(DICT, 'generated_part', true)
      g
    end

    def add_rounded_slab(ents, x0, x1, y0, y1, z0, z1, radius, corner, name)
      g = ents.add_group
      g.name = name
      pts = rounded_rect_points(x0,x1,y0,y1,radius,corner).map { |x,y| Geom::Point3d.new(x,y,z0) }
      f = g.entities.add_face(pts)
      raise "Nuk u krijua pjesa #{name}." unless f
      f.reverse! if f.normal.z < 0
      f.pushpull(z1-z0)
      g.entities.grep(Sketchup::Edge).each do |edge|
        next unless edge.faces.length == 2
        angle = edge.faces[0].normal.angle_between(edge.faces[1].normal) rescue Math::PI
        if angle < 20.degrees
          edge.soft = true; edge.smooth = true
        end
      end
      g.set_attribute(PART_DICT, 'role', name)
      g.set_attribute(DICT, 'generated_part', true)
      g
    end

    def arc_angles_for(corner)
      case corner
      when 'bottom_left' then [180.0, 270.0]
      when 'top_right' then [0.0, 90.0]
      when 'top_left' then [90.0, 180.0]
      else [-90.0, 0.0]
      end
    end

    def corner_center(x0,x1,y0,y1,r,corner)
      case corner
      when 'bottom_left' then [x0+r,y0+r]
      when 'top_right' then [x1-r,y1-r]
      when 'top_left' then [x0+r,y1-r]
      else [x1-r,y0+r]
      end
    end

    def add_curved_wall(ents, x0,x1,y0,y1,z0,z1,r,t,corner)
      # Annular quarter-panel: outer radius follows the cabinet outline and the
      # inner radius preserves the material thickness.
      ri = [r-t, 0.5.mm].max
      cx,cy = corner_center(x0,x1,y0,y1,r,corner)
      a0,a1 = arc_angles_for(corner)
      outer = (0..SEGMENTS).map do |k|
        a=(a0+(a1-a0)*k.to_f/SEGMENTS)*Math::PI/180.0
        [cx+Math.cos(a)*r, cy+Math.sin(a)*r]
      end
      inner = (0..SEGMENTS).to_a.reverse.map do |k|
        a=(a0+(a1-a0)*k.to_f/SEGMENTS)*Math::PI/180.0
        [cx+Math.cos(a)*ri, cy+Math.sin(a)*ri]
      end
      g = ents.add_group
      g.name = 'AJ_RADIUS_CURVED_FRONT'
      pts=(outer+inner).map { |x,y| Geom::Point3d.new(x,y,z0) }
      f=g.entities.add_face(pts)
      raise 'Nuk u krijua paneli i lakuar.' unless f
      f.reverse! if f.normal.z < 0
      f.pushpull(z1-z0)
      g.entities.grep(Sketchup::Edge).each do |edge|
        next unless edge.faces.length == 2
        angle = edge.faces[0].normal.angle_between(edge.faces[1].normal) rescue Math::PI
        if angle < 20.degrees
          edge.soft=true; edge.smooth=true
        end
      end
      g.set_attribute(PART_DICT, 'role', 'CURVED_FRONT')
      g.set_attribute(DICT, 'radius_mm', r.to_mm)
      g.set_attribute(DICT, 'thickness_mm', t.to_mm)
      g.set_attribute(DICT, 'generated_part', true)
      g
    end

    def build_complete_radius_cabinet(root, radius_mm, vertical_corner)
      parent_ents = Sketchup.active_model.active_entities
      bb = local_bounds(root)
      x0,x1 = bb.min.x, bb.max.x
      y0,y1 = bb.min.y, bb.max.y
      z0,z1 = bb.min.z, bb.max.z
      w=x1-x0; d=y1-y0; h=z1-z0
      r = radius_mm.mm
      t_mm = infer_thickness_mm(root)
      t = t_mm.mm
      raise 'Korpusi është tepër i vogël për trashësinë e materialit.' if [w,d,h].min <= t*2
      raise 'Radiusi duhet të jetë më i madh se trashësia e materialit.' if r <= t
      corner = {'front_right'=>'bottom_right','front_left'=>'bottom_left','back_right'=>'top_right','back_left'=>'top_left'}[vertical_corner] || 'bottom_right'

      repl = parent_ents.add_group
      repl.name = "#{name_for(root)} — RADIUS R#{radius_mm.round}"
      repl.transformation = root.transformation
      ents = repl.entities

      # Top and bottom carry the true radius footprint.
      add_rounded_slab(ents,x0,x1,y0,y1,z0,z0+t,r,corner,'AJ_RADIUS_BOTTOM')
      add_rounded_slab(ents,x0,x1,y0,y1,z1-t,z1,r,corner,'AJ_RADIUS_TOP')

      vz0=z0+t; vz1=z1-t
      # Four straight carcass boundaries. The two boundaries meeting the radius
      # are shortened exactly to the tangent points; opposite boundaries stay full.
      if corner == 'bottom_right'
        add_box(ents,x0,y0,vz0,x1-r,y0+t,vz1,'AJ_RADIUS_FRONT_STRAIGHT')
        add_box(ents,x1-t,y0+r,vz0,x1,y1,vz1,'AJ_RADIUS_RIGHT_STRAIGHT')
        add_box(ents,x0,y1-t,vz0,x1,y1,vz1,'AJ_RADIUS_BACK')
        add_box(ents,x0,y0,vz0,x0+t,y1,vz1,'AJ_RADIUS_LEFT_SIDE')
      elsif corner == 'bottom_left'
        add_box(ents,x0+r,y0,vz0,x1,y0+t,vz1,'AJ_RADIUS_FRONT_STRAIGHT')
        add_box(ents,x0,y0+r,vz0,x0+t,y1,vz1,'AJ_RADIUS_LEFT_STRAIGHT')
        add_box(ents,x0,y1-t,vz0,x1,y1,vz1,'AJ_RADIUS_BACK')
        add_box(ents,x1-t,y0,vz0,x1,y1,vz1,'AJ_RADIUS_RIGHT_SIDE')
      elsif corner == 'top_right'
        add_box(ents,x0,y1-t,vz0,x1-r,y1,vz1,'AJ_RADIUS_BACK_STRAIGHT')
        add_box(ents,x1-t,y0,vz0,x1,y1-r,vz1,'AJ_RADIUS_RIGHT_STRAIGHT')
        add_box(ents,x0,y0,vz0,x1,y0+t,vz1,'AJ_RADIUS_FRONT')
        add_box(ents,x0,y0,vz0,x0+t,y1,vz1,'AJ_RADIUS_LEFT_SIDE')
      else # top_left
        add_box(ents,x0+r,y1-t,vz0,x1,y1,vz1,'AJ_RADIUS_BACK_STRAIGHT')
        add_box(ents,x0,y0,vz0,x0+t,y1-r,vz1,'AJ_RADIUS_LEFT_STRAIGHT')
        add_box(ents,x0,y0,vz0,x1,y0+t,vz1,'AJ_RADIUS_FRONT')
        add_box(ents,x1-t,y0,vz0,x1,y1,vz1,'AJ_RADIUS_RIGHT_SIDE')
      end
      add_curved_wall(ents,x0,x1,y0,y1,vz0,vz1,r,t,corner)

      repl.set_attribute(DICT,'type','COMPLETE_RADIUS_CABINET')
      repl.set_attribute(DICT,'radius_mm',radius_mm)
      repl.set_attribute(DICT,'corner',vertical_corner)
      repl.set_attribute(DICT,'thickness_mm',t_mm)
      repl.set_attribute(DICT,'segments',SEGMENTS)
      repl.set_attribute(DICT,'generated_at',Time.now.to_s)
      repl
    end

    def store_meta(entities, type, r, corner, target_mode, target_name, info)
      now = Time.now.to_s
      entities.compact.uniq.each do |e|
        e.set_attribute(DICT, 'type', type)
        e.set_attribute(DICT, 'radius_mm', r)
        e.set_attribute(DICT, 'corner', corner)
        e.set_attribute(DICT, 'target_mode', target_mode)
        e.set_attribute(DICT, 'target_name', target_name)
        e.set_attribute(DICT, 'geometry_info', JSON.generate(info))
        e.set_attribute(DICT, 'updated_at', now)
      end
    end

    def build_panel_corner_solid(ents, bb, i, r, corner)
      mn = [bb.min.x, bb.min.y, bb.min.z]; mx = [bb.max.x, bb.max.y, bb.max.z]
      ua=i['u_axis']; va=i['v_axis']; wa=i['w_axis']
      u0,u1=mn[ua],mx[ua]; v0,v1=mn[va],mx[va]; w0,w1=mn[wa],mx[wa]
      pts = rounded_rect_points(u0,u1,v0,v1,r,corner).map { |u,v| p3(ua,va,wa,u,v,w0) }
      f = ents.add_face(pts); raise 'Nuk u krijua faqja e frontit.' unless f
      sign = f.normal.to_a[wa] >= 0 ? 1.0 : -1.0
      f.pushpull((w1-w0)*sign)
    end

    def build_vertical_rounded_solid(ents, bb, i, r, corner)
      mn=[bb.min.x,bb.min.y,bb.min.z]; mx=[bb.max.x,bb.max.y,bb.max.z]
      aa=i['a_axis']; ba=i['b_axis']; ha=i['h_axis']
      a0,a1=mn[aa],mx[aa]; b0,b1=mn[ba],mx[ba]; h0,h1=mn[ha],mx[ha]
      map = {'front_right'=>'bottom_right','front_left'=>'bottom_left','back_right'=>'top_right','back_left'=>'top_left'}
      c = map[corner] || 'bottom_right'
      pts = rounded_rect_points(a0,a1,b0,b1,r,c).map { |a,b| p3(aa,ba,ha,a,b,h0) }
      f = ents.add_face(pts); raise 'Nuk u krijua profili horizontal i kthesës 3D.' unless f
      sign = f.normal.to_a[ha] >= 0 ? 1.0 : -1.0
      f.pushpull((h1-h0)*sign)
      # Soften the vertical facet edges along the arc for a clean curved appearance.
      ents.grep(Sketchup::Edge).each do |edge|
        next unless edge.faces.length == 2
        v = edge.line[1]
        vertical = v.to_a.each_with_index.max_by { |x,_idx| x.abs }[1] == ha
        next unless vertical
        angle = edge.faces[0].normal.angle_between(edge.faces[1].normal) rescue Math::PI
        if angle < 20.degrees
          edge.soft = true
          edge.smooth = true
        end
      end
    end

    def rounded_rect_points(u0,u1,v0,v1,r,c)
      case c
      when 'bottom_left'
        arc(u0+r,v0+r,r,180,270) + [[u1,v0],[u1,v1],[u0,v1]]
      when 'top_right'
        [[u0,v0],[u1,v0],[u1,v1-r]] + arc(u1-r,v1-r,r,0,90) + [[u0,v1]]
      when 'top_left'
        [[u0,v0],[u1,v0],[u1,v1],[u0+r,v1]] + arc(u0+r,v1-r,r,90,180)
      else
        [[u0,v0],[u1-r,v0]] + arc(u1-r,v0+r,r,-90,0) + [[u1,v1],[u0,v1]]
      end
    end

    def arc(cu,cv,r,a0,a1)
      (1..SEGMENTS).map do |k|
        a=(a0+(a1-a0)*k.to_f/SEGMENTS)*Math::PI/180.0
        [cu+Math.cos(a)*r,cv+Math.sin(a)*r]
      end
    end

    def p3(ua,va,wa,u,v,w)
      a=[0.0,0.0,0.0]; a[ua]=u; a[va]=v; a[wa]=w; Geom::Point3d.new(*a)
    end

    def esc(v); CGI.escapeHTML(v.to_s); end
    def fmt(v); n=v.to_f; (n-n.round).abs<0.01 ? n.round.to_s : format('%.1f',n); end

    def report_html(title, subtitle, body, paper = 'A4')
      <<~HTML
      <!doctype html><html lang="sq"><head><meta charset="utf-8"><title>#{esc(title)}</title><style>
      @page{size:#{paper.to_s.upcase=='A3' ? 'A3' : 'A4'} landscape;margin:8mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#17243a;margin:0;background:white}header{border-bottom:3px solid #173b63;padding-bottom:8px;margin-bottom:10px;display:flex;justify-content:space-between}h1{font-size:19px;margin:0;color:#173b63}.small{font-size:8.5pt;color:#66788d}.card{border:1.5px solid #1d3a55;border-radius:8px;padding:5mm}.drawing{height:100mm;display:flex;align-items:center;justify-content:center}.spec{display:grid;grid-template-columns:repeat(4,1fr);border:1px solid #cad3db}.spec>div{padding:2.5mm;border-right:1px solid #d7dfe6;border-bottom:1px solid #d7dfe6}.spec small{display:block;font-size:6.5pt;color:#66798a}.spec b{display:block;font-size:8.5pt;margin-top:.8mm}.note{margin-top:3mm;padding:2.5mm;background:#fff7ea;border:1px solid #e2bd82;font-size:8pt}.panel{fill:#eef2f5;stroke:#172b3f;stroke-width:2}.dim{stroke:#44576b;stroke-width:1.1}.rdim{stroke:#a45b1f;stroke-width:1.7}.txt{font-size:13px;fill:#263b50;text-anchor:middle}.rtext{font-size:16px;font-weight:900;fill:#a45b1f;text-anchor:middle}.sheetgrid{display:grid;grid-template-columns:1.35fr 1fr;gap:4mm}.views{display:grid;grid-template-columns:1fr 1fr;gap:3mm}.viewbox{border:1px solid #b8c6d2;border-radius:6px;padding:2mm;background:#fbfcfd}.viewtitle{font-size:7pt;font-weight:800;color:#173b63;margin-bottom:1mm}.parts{width:100%;border-collapse:collapse;font-size:7pt}.parts th,.parts td{border:1px solid #c9d3dc;padding:1.5mm;text-align:left}.parts th{background:#eaf0f5}.formula{display:grid;grid-template-columns:repeat(3,1fr);gap:2mm;margin-top:3mm}.formula div{border:1px solid #cbd6df;border-radius:5px;padding:2mm}.formula small{display:block;color:#66788d}.formula b{font-size:9pt}.titleblock{margin-top:3mm;border:2px solid #173b63;display:grid;grid-template-columns:2fr 1fr 1fr 1fr}.titleblock>div{padding:2mm;border-right:1px solid #173b63}.detail{background:#fff8ed;border:1px solid #d8a95a;padding:2.5mm;border-radius:5px;font-size:7.5pt;line-height:1.45}@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
      </style></head><body><header><div><h1>AJ CABINET PRODUCTION SYSTEM</h1><div>#{esc(title)}</div></div><div style="text-align:right"><b>AJ Radius Panel PRO</b><br><span class="small">#{Time.now.strftime('%d.%m.%Y %H:%M')}</span></div></header><p class="small">#{esc(subtitle)}</p>#{body}<script>window.print()</script></body></html>
      HTML
    end

    def top_view_svg(a_mm,b_mm,r_mm,corner)
      a=[a_mm.to_f,1].max; b=[b_mm.to_f,1].max; r=[[r_mm.to_f,0.1].max,[a,b].min].min
      sc=[380.0/a,220.0/b].min; w=a*sc; h=b*sc; rr=r*sc; x0=90.0; y0=285.0; x1=x0+w; y1=y0-h
      map={'front_right'=>'bottom_right','front_left'=>'bottom_left','back_right'=>'top_right','back_left'=>'top_left'}; c=map[corner]||'bottom_right'
      path=case c
      when 'bottom_left' then "M #{x0+rr} #{y0} L #{x1} #{y0} L #{x1} #{y1} L #{x0} #{y1} L #{x0} #{y0-rr} A #{rr} #{rr} 0 0 0 #{x0+rr} #{y0} Z"
      when 'top_right' then "M #{x0} #{y0} L #{x1} #{y0} L #{x1} #{y1+rr} A #{rr} #{rr} 0 0 0 #{x1-rr} #{y1} L #{x0} #{y1} Z"
      when 'top_left' then "M #{x0} #{y0} L #{x1} #{y0} L #{x1} #{y1} L #{x0+rr} #{y1} A #{rr} #{rr} 0 0 0 #{x0} #{y1+rr} L #{x0} #{y0} Z"
      else "M #{x0} #{y0} L #{x1-rr} #{y0} A #{rr} #{rr} 0 0 0 #{x1} #{y0-rr} L #{x1} #{y1} L #{x0} #{y1} Z" end
      cx=c.include?('right') ? x1-rr : x0+rr; cy=c.include?('bottom') ? y0-rr : y1+rr
      <<~SVG
      <svg viewBox="0 0 580 350" xmlns="http://www.w3.org/2000/svg"><path d="#{path}" class="panel"/><line x1="#{x0}" y1="#{y0+28}" x2="#{x1}" y2="#{y0+28}" class="dim"/><text x="#{(x0+x1)/2}" y="#{y0+23}" class="txt">#{fmt(a)} mm</text><line x1="#{x0-28}" y1="#{y0}" x2="#{x0-28}" y2="#{y1}" class="dim"/><text x="#{x0-38}" y="#{(y0+y1)/2}" transform="rotate(-90 #{x0-38} #{(y0+y1)/2})" class="txt">#{fmt(b)} mm</text><circle cx="#{cx}" cy="#{cy}" r="3" fill="#a45b1f"/><line x1="#{cx}" y1="#{cy}" x2="#{c.include?('right') ? cx+rr*0.7 : cx-rr*0.7}" y2="#{c.include?('bottom') ? cy+rr*0.7 : cy-rr*0.7}" class="rdim"/><text x="#{cx}" y="#{cy-12}" class="rtext">R#{fmt(r)}</text><text x="290" y="24" class="txt" style="font-weight:800">PAMJA NGA LART — KTHESË 3D VERTIKALE</text></svg>
      SVG
    end

    def front_view_svg(u_mm,v_mm,r_mm,corner)
      u=[u_mm.to_f,1].max; v=[v_mm.to_f,1].max; r=[[r_mm.to_f,0.1].max,[u,v].min/2.0].min
      sc=[380.0/u,220.0/v].min; w=u*sc; h=v*sc; rr=r*sc; x0=90.0; y0=285.0; x1=x0+w; y1=y0-h
      path=case corner
      when 'bottom_left' then "M #{x0+rr} #{y0} L #{x1} #{y0} L #{x1} #{y1} L #{x0} #{y1} L #{x0} #{y0-rr} A #{rr} #{rr} 0 0 0 #{x0+rr} #{y0} Z"
      when 'top_right' then "M #{x0} #{y0} L #{x1} #{y0} L #{x1} #{y1+rr} A #{rr} #{rr} 0 0 0 #{x1-rr} #{y1} L #{x0} #{y1} Z"
      when 'top_left' then "M #{x0} #{y0} L #{x1} #{y0} L #{x1} #{y1} L #{x0+rr} #{y1} A #{rr} #{rr} 0 0 0 #{x0} #{y1+rr} L #{x0} #{y0} Z"
      else "M #{x0} #{y0} L #{x1-rr} #{y0} A #{rr} #{rr} 0 0 0 #{x1} #{y0-rr} L #{x1} #{y1} L #{x0} #{y1} Z" end
      <<~SVG
      <svg viewBox="0 0 580 350" xmlns="http://www.w3.org/2000/svg"><path d="#{path}" class="panel"/><text x="290" y="24" class="txt" style="font-weight:800">PAMJA E FRONTIT — RADIUS CEPI</text><text x="290" y="330" class="rtext">R#{fmt(r)}</text></svg>
      SVG
    end

    def simple_front_svg(width_mm,height_mm,r_mm,side)
      w=[width_mm.to_f,1].max; h=[height_mm.to_f,1].max; sc=[360.0/w,190.0/h].min
      ww=w*sc; hh=h*sc; x=70; y=235-hh
      <<~SVG
      <svg viewBox="0 0 500 270" xmlns="http://www.w3.org/2000/svg">
        <rect x="#{x}" y="#{y}" width="#{ww}" height="#{hh}" class="panel"/>
        <line x1="#{x}" y1="#{y+hh+22}" x2="#{x+ww}" y2="#{y+hh+22}" class="dim"/>
        <text x="#{x+ww/2}" y="#{y+hh+18}" class="txt">#{fmt(w)} mm</text>
        <line x1="#{x-24}" y1="#{y}" x2="#{x-24}" y2="#{y+hh}" class="dim"/>
        <text x="#{x-35}" y="#{y+hh/2}" transform="rotate(-90 #{x-35} #{y+hh/2})" class="txt">#{fmt(h)} mm</text>
        <text x="250" y="22" class="txt" style="font-weight:800">PAMJA BALLORE</text>
        <text x="250" y="258" class="rtext">FRONT I LAKUAR • R#{fmt(r_mm)} • #{esc(side)}</text>
      </svg>
      SVG
    end

    def simple_side_svg(depth_mm,height_mm,r_mm)
      d=[depth_mm.to_f,1].max; h=[height_mm.to_f,1].max; sc=[300.0/d,190.0/h].min
      dd=d*sc; hh=h*sc; x=90; y=235-hh
      <<~SVG
      <svg viewBox="0 0 500 270" xmlns="http://www.w3.org/2000/svg">
        <rect x="#{x}" y="#{y}" width="#{dd}" height="#{hh}" class="panel"/>
        <line x1="#{x}" y1="#{y+hh+22}" x2="#{x+dd}" y2="#{y+hh+22}" class="dim"/>
        <text x="#{x+dd/2}" y="#{y+hh+18}" class="txt">#{fmt(d)} mm</text>
        <text x="250" y="22" class="txt" style="font-weight:800">PAMJA ANËSORE</text>
        <text x="250" y="258" class="rtext">TANGJENTA R#{fmt(r_mm)}</text>
      </svg>
      SVG
    end

    def radius_detail_svg(r_mm, thickness_mm)
      r=[r_mm.to_f,1].max; t=[[thickness_mm.to_f,1].max,r-1].min; ro=150.0; ri=ro*(r-t)/r
      <<~SVG
      <svg viewBox="0 0 420 270" xmlns="http://www.w3.org/2000/svg">
       <path d="M55 220 A150 150 0 0 0 205 70" fill="none" stroke="#173b63" stroke-width="14"/>
       <path d="M55 220 A#{ri} #{ri} 0 0 0 #{55+ri} #{220-ri}" fill="none" stroke="#f8fbfd" stroke-width="3"/>
       <circle cx="55" cy="70" r="3" fill="#a45b1f"/>
       <line x1="55" y1="70" x2="170" y2="185" class="rdim"/>
       <text x="138" y="128" class="rtext">R#{fmt(r)}</text>
       <text x="210" y="205" class="txt">Trashësi #{fmt(t)} mm</text>
       <text x="210" y="24" class="txt" style="font-weight:800">DETAJI A — FRONTI I LAKUAR</text>
      </svg>
      SVG
    end

    def find_generated_radius_part(root, part_type=nil, role_re=nil)
      found=nil
      walk=nil
      walk=lambda do |container|
        child_entities(container).each do |e|
          next unless e.is_a?(Sketchup::Group) || e.is_a?(Sketchup::ComponentInstance)
          pt=e.get_attribute(DICT,'part_type','').to_s rescue ''
          rl=role_for(e).to_s
          if (!part_type || pt==part_type) && (!role_re || rl =~ role_re)
            found=e; return
          end
          walk.call(e) unless found
        end
      end
      walk.call(root)
      found
    rescue StandardError
      nil
    end

    def curved_front_blank_data(root, r_mm, corner, gap_mm=4.0)
      gen=find_generated_radius_part(root,'CURVED_FRONT_CONTINUOUS',/front|door|der[eë]/i)
      if gen
        len=gen.get_attribute(DICT,'fabrication_blank_length_mm',nil)
        hei=gen.get_attribute(DICT,'fabrication_blank_height_mm',nil)
        arc=gen.get_attribute(DICT,'arc_length_mm',nil)
        straight=gen.get_attribute(DICT,'straight_projection_mm',nil)
        ext=gen.get_attribute(DICT,'front_extension_mm',nil)
        th=gen.get_attribute(DICT,'thickness_mm',nil)
        if len && hei
          return {length:len.to_f,height:hei.to_f,arc:(arc||Math::PI*r_mm.to_f/2.0).to_f,
                  straight:(straight||0).to_f,extension:(ext||0).to_f,thickness:(th||infer_thickness_mm(root)).to_f}
        end
      end
      p=choose_parts_for_radius(root,corner)
      h=p[:front]
      return nil unless h
      b=h[:bounds]
      original=(b[:x1]-b[:x0]).to_mm.abs
      straight=[original-r_mm.to_f,0.0].max
      arc=Math::PI*r_mm.to_f/2.0
      developed=straight+arc
      {length:developed,height:(b[:z1]-b[:z0]).to_mm.abs,arc:arc,straight:straight,extension:developed-original,thickness:h[:dims].min.to_f}
    end

    def curved_front_fabrication_svg(root, r_mm, corner, gap_mm=4.0)
      data=curved_front_blank_data(root,r_mm,corner,gap_mm)
      return '<div class="detail">Fronti nuk u identifikua për detajin e fabrikimit.</div>' unless data
      straight=data[:straight]; arc=data[:arc]; developed=data[:length]; ext=data[:extension]
      blank_h=data[:height]; thickness=data[:thickness]
      inner_r=[r_mm.to_f-thickness.to_f,0.0].max
      inner_arc=Math::PI*inner_r/2.0
      <<~SVG
      <svg viewBox="0 0 760 330" xmlns="http://www.w3.org/2000/svg">
        <defs><marker id="arr" markerWidth="7" markerHeight="7" refX="3.5" refY="3.5" orient="auto"><path d="M0,0 L7,3.5 L0,7 Z" fill="#44576b"/></marker></defs>
        <path d="M70 220 L#{70+straight*0.55} 220 A#{r_mm*0.55} #{r_mm*0.55} 0 0 0 #{70+(straight+r_mm)*0.55} #{220-r_mm*0.55}" fill="none" stroke="#173b63" stroke-width="13" stroke-linecap="round"/>
        <line x1="70" y1="260" x2="#{70+straight*0.55}" y2="260" class="dim" marker-start="url(#arr)" marker-end="url(#arr)"/>
        <text x="#{70+straight*0.275}" y="252" class="txt">Drejt #{fmt(straight)} mm</text>
        <line x1="#{70+straight*0.55}" y1="220" x2="#{70+straight*0.55}" y2="95" stroke="#a45b1f" stroke-dasharray="5 4"/>
        <text x="#{80+straight*0.55}" y="112" class="rtext">Tangjenta</text>
        <text x="#{70+(straight+r_mm*0.62)*0.55}" y="145" class="rtext">R#{fmt(r_mm)}</text>
        <text x="380" y="25" class="txt" style="font-weight:800">DETAJI I DERËS / FRONTIT TË LAKUAR — ZHVILLIMI PËR PRODHIM</text>
        <text x="380" y="286" class="rtext">PANELI TOTAL PËR LAKIM: #{fmt(developed)} × #{fmt(blank_h)} mm</text>
        <text x="380" y="310" class="txt">Hark 90° = #{fmt(arc)} mm • Segment drejt = #{fmt(straight)} mm • Gap real = #{fmt(gap_mm)} mm</text>
        <text x="380" y="328" class="txt">R brendshëm = #{fmt(inner_r)} mm • Hark brendshëm = #{fmt(inner_arc)} mm • Shtesë ndaj projekcionit = #{fmt(ext)} mm</text>
      </svg>
      SVG
    end

    def corner_clearance_detail_svg(r_mm, gap_mm, thickness_mm)
      <<~SVG
      <svg viewBox="0 0 520 300" xmlns="http://www.w3.org/2000/svg">
        <path d="M70 235 A150 150 0 0 0 220 85" fill="none" stroke="#173b63" stroke-width="16"/>
        <rect x="#{220+gap_mm.to_f*2.4}" y="75" width="28" height="170" fill="#eef2f5" stroke="#172b3f" stroke-width="2"/>
        <line x1="220" y1="260" x2="#{220+gap_mm.to_f*2.4}" y2="260" class="rdim"/>
        <text x="#{220+gap_mm.to_f*1.2}" y="282" class="rtext">#{fmt(gap_mm)} mm</text>
        <text x="260" y="24" class="txt" style="font-weight:800">DETAJI B — LUFTA DERË ↔ ANËSORE</text>
        <text x="260" y="55" class="txt">Kontroll i detyrueshëm i hapësirës reale në fund të harkut</text>
        <text x="120" y="170" class="rtext">R#{fmt(r_mm)}</text>
        <text x="392" y="170" class="txt">Anësore #{fmt(thickness_mm)} mm</text>
      </svg>
      SVG
    end

    def report_part_rows(root, corner)
      p=choose_parts_for_radius(root,corner)
      rows=[]
      ([['Front / Derë',p[:front]],['Tavan',p[:top]],['Fund',p[:bottom]],['Anësore',p[:side]]] + Array(p[:shelves]).each_with_index.map{|h,i|["Raft #{i+1}",h]} + Array(p[:traverses]).each_with_index.map{|h,i|["Traversë përpara #{i+1}",h]}).each do |label,h|
        next unless h
        d=h[:dims].sort
        rows << "<tr><td>#{esc(label)}</td><td>#{esc(h[:name])}</td><td>#{fmt(d[2])} × #{fmt(d[1])} × #{fmt(d[0])}</td><td>#{esc(h[:role])}</td></tr>"
      end
      rows.join
    end

    def print_technical_report(opts)
      root=report_root; raise 'Nuk u gjet korpusi i radiusit. Apliko radiusin ose selekto korpusin dhe provo përsëri.' unless root
      remember_root(root)
      r=opts['radius_mm'].to_f; raise 'Radiusi duhet të jetë > 0 mm.' if r<=0
      paper=(opts['paper']||'A3').to_s.upcase=='A4' ? 'A4' : 'A3'
      if opts['mode'].to_s=='vertical'
        i=solid_info(root); mx=[i['a_mm'],i['b_mm']].min
        raise "Radiusi maksimal është #{mx.round(2)} mm." if r>mx+0.001
        c=opts['vertical_corner'].to_s
        side={'front_right'=>'Djathtas përpara','front_left'=>'Majtas përpara','back_right'=>'Djathtas mbrapa','back_left'=>'Majtas mbrapa'}[c]||c
        package=(opts['radius_package']||'full').to_s
        variant=(opts['radius_variant']||'curved_front').to_s
        gap=4.0
        radius_top=opts.key?('radius_top') ? !!opts['radius_top'] : root.get_attribute(DICT,'radius_top',true)
        radius_bottom=opts.key?('radius_bottom') ? !!opts['radius_bottom'] : root.get_attribute(DICT,'radius_bottom',true)
        shelves=opts.key?('radius_shelves') ? !!opts['radius_shelves'] : true
        traverses=opts.key?('radius_traverses') ? !!opts['radius_traverses'] : root.get_attribute(DICT,'radius_traverses',true)
        report_door_detail=opts.key?('report_door_detail') ? !!opts['report_door_detail'] : true
        report_detail=(opts['report_detail'] || root.get_attribute(DICT,'report_detail','industrial')).to_s
        gap=4.0
        side_return=opts.fetch('side_return_mm', root.get_attribute(DICT,'side_return_mm',0)).to_f
        fixed_package=(opts['fixed_package'] || root.get_attribute(DICT,'fixed_package','side_tb')).to_s
        t=infer_thickness_mm(root)
        arc=Math::PI*r/2.0; inner_arc=Math::PI*[r-t,0].max/2.0; chord=Math.sqrt(2)*r; tangent=r
        top=top_view_svg(i['a_mm'],i['b_mm'],r,c)
        front=simple_front_svg(i['a_mm'],i['height_mm'],r,side)
        side_svg=simple_side_svg(i['b_mm'],i['height_mm'],r)
        detail=radius_detail_svg(r,t)
        front_fab=curved_front_fabrication_svg(root,r,c,gap)
        blank_data=curved_front_blank_data(root,r,c,gap)
        blank_dim=blank_data ? "#{fmt(blank_data[:length])} × #{fmt(blank_data[:height])} mm" : '—'
        clear_detail=corner_clearance_detail_svg(r,gap,t)
        rows=report_part_rows(root,c)
        body=<<~HTML
        <section class="card">
          <div class="sheetgrid">
            <div>
              <div class="views">
                <div class="viewbox"><div class="viewtitle">01 • PLAN / PAMJA NGA LART</div>#{top}</div>
                <div class="viewbox"><div class="viewtitle">02 • PAMJA BALLORE</div>#{front}</div>
                <div class="viewbox"><div class="viewtitle">03 • PAMJA ANËSORE</div>#{side_svg}</div>
                <div class="viewbox"><div class="viewtitle">04 • DETAJI A / RADIUSI</div>#{detail}</div>
              </div>
              <div class="formula">
                <div><small>RADIUSI JASHTËM</small><b>R#{fmt(r)} mm</b></div>
                <div><small>GJATËSIA E HARKUT 90°</small><b>#{fmt(arc)} mm</b></div>
                <div><small>CHORD / KORDA</small><b>#{fmt(chord)} mm</b></div>
                <div><small>RADIUSI I BRENDSHËM</small><b>R#{fmt([r-t,0].max)} mm</b></div>
                <div><small>HARKU I BRENDSHËM</small><b>#{fmt(inner_arc)} mm</b></div>
                <div><small>TANGJENTA X/Y</small><b>#{fmt(tangent)} / #{fmt(tangent)} mm</b></div>
              </div>
            </div>
            <div>
              <div class="viewtitle">LISTA TEKNIKE E PJESËVE TË RADIUSIT</div>
              <table class="parts"><thead><tr><th>Pjesa</th><th>Emri</th><th>Blank / Bounds mm</th><th>Roli</th></tr></thead><tbody>#{rows}</tbody></table>
              <div class="spec" style="grid-template-columns:1fr 1fr;margin-top:3mm">
                <div><small>KORPUSI</small><b>#{esc(name_for(root))}</b></div><div><small>FORMATI</small><b>#{paper} Landscape</b></div>
                <div><small>PLAN</small><b>#{fmt(i['a_mm'])} × #{fmt(i['b_mm'])} mm</b></div><div><small>LARTËSIA</small><b>#{fmt(i['height_mm'])} mm</b></div>
                <div><small>RADIUS</small><b>R#{fmt(r)} mm</b></div><div><small>TRASHËSI NOMINALE</small><b>#{fmt(t)} mm</b></div>
                <div><small>ORIENTIMI</small><b>#{esc(side)}</b></div><div><small>VARIANTI</small><b>#{esc(variant)}</b></div>
                <div><small>GAP FRONT/ANËSORE</small><b>#{fmt(gap)} mm (LOCK)</b></div><div><small>RAFTET RADIUS</small><b>#{shelves ? 'PO' : 'JO'}</b></div>
                <div><small>TRAVERSA E PËRPARME</small><b>#{traverses ? 'RADIUS' : 'PA NDRYSHIM'}</b></div><div><small>TRAVERSA MBRAPA</small><b>GJITHMONË E DREJTË</b></div>
                <div><small>PANELI TOTAL PËR LAKIM</small><b>#{blank_dim}</b></div><div><small>NIVELI I RAPORTIT</small><b>#{esc(report_detail)}</b></div>
                <div><small>KTHIMI FIX</small><b>#{fmt(side_return)} mm</b></div><div><small>PAKETA</small><b>#{esc(package)}</b></div>
                <div><small>PAKETA FIX</small><b>#{esc(fixed_package)}</b></div><div><small>BURIMI I RAPORTIT</small><b>Korpusi i fundit / selektimi</b></div>
              </div>

            </div>
          </div>
          <div style="page-break-before:always"></div>
          <section class="card">
            <div class="viewtitle">05 • DETAJI I DERËS NË KËND / FRONTI I LAKUAR</div>
            <div class="viewbox">#{front_fab}</div>
            <div class="views" style="margin-top:3mm">
              <div class="viewbox"><div class="viewtitle">06 • DETAJI B — GAP 4 mm</div>#{clear_detail}</div>
              <div class="viewbox"><div class="viewtitle">07 • DETAJI C — RADIUS / TRASHËSI</div>#{detail}</div>
            </div>
            <div class="formula">
              <div><small>GJATËSIA E HARKUT JASHTËM</small><b>#{fmt(arc)} mm</b></div>
              <div><small>GJATËSIA E HARKUT BRENDSHËM</small><b>#{fmt(inner_arc)} mm</b></div>
              <div><small>KORDA 90°</small><b>#{fmt(chord)} mm</b></div>
              <div><small>TANGJENTA</small><b>#{fmt(tangent)} mm</b></div>
              <div><small>LUFTA FRONT–ANËSORE</small><b>4.00 mm</b></div>
              <div><small>TRAVERSA E PËRPARME</small><b>#{traverses ? 'NDJEK RADIUSIN' : 'PA NDRYSHIM'}</b></div>
              <div><small>TRAVERSA MBRAPA</small><b>GJITHMONË E DREJTË</b></div>
              <div><small>PANELI TOTAL PËR LAKIM</small><b>#{blank_dim}</b></div>
            </div>
            #{report_door_detail ? "<div class='detail' style='margin-top:3mm'><b>DETAJI I FRONTIT PËR PRODHIM</b><br>Rrezja e jashtme: R#{fmt(r)} mm • Harku 90°: #{fmt(arc)} mm • Korda: #{fmt(chord)} mm • Tangjenta: #{fmt(tangent)} mm.<br>Dimensioni TOTAL i panelit para lakimit: <b>#{blank_dim}</b>. Gjatësia e zhvilluar = segmenti i drejtë + harku 90°.<br>Gap-i final te anësorja: 4.00 mm, i matur pas pikës fundore të harkut. Traversa mbrapa mbetet e drejtë.</div>" : ''}
            <div class="detail" style="margin-top:3mm"><b>KONTROLLET PARA PRODHIMIT</b><br>
              1. Mat dimensionin e drejtë deri te tangjenta dhe verifiko R në plan.<br>
              2. Kontrollo gjatësinë e zhvilluar të frontit para lakimit/formimit.<br>
              3. Në fund të harkut, distanca nga pika fundore e harkut te fillimi i anësores duhet të jetë saktësisht 4.00 mm — jo 18/20 mm overlay.<br>
              4. Tavani, fundi, raftet dhe vetëm traversa e përparme e aktivizuar përdorin të njëjtën qendër radiusi; traversa mbrapa mbetet e drejtë.<br>
              5. Mos përdor dimensionin e projektuar si gjatësi prerjeje për frontin e lakuar; përdor gjatësinë e zhvilluar.</div>
          </section>
          <div class="titleblock"><div><b>AJ CABINET STUDIO PRO — KORPUS RADIUS</b><br><span class="small">Shop Drawing / Production Technical Plan</span></div><div><small>RADIUS</small><br><b>R#{fmt(r)}</b></div><div><small>VERSION</small><br><b>#{VERSION}</b></div><div><small>DATA</small><br><b>#{Time.now.strftime('%d.%m.%Y')}</b></div></div>
        </section>
        HTML
        title='RAPORT TEKNIK — KORPUS RADIUS / SHOP DRAWING'
      else
        c=opts['corner'].to_s; target,target_mode,target_name=resolve_front_target(root,c); i=panel_info(target); mx=[i['u_mm'],i['v_mm']].min/2.0
        raise "Radiusi maksimal është #{mx.round(2)} mm." if r>mx+0.001
        svg=front_view_svg(i['u_mm'],i['v_mm'],r,c)
        body="<section class='card'><div class='drawing'>#{svg}</div><div class='spec'><div><small>FRONTI</small><b>#{esc(target_name)}</b></div><div><small>BLANK</small><b>#{fmt(i['u_mm'])} × #{fmt(i['v_mm'])} × #{fmt(i['thickness_mm'])} mm</b></div><div><small>RADIUSI</small><b>R#{fmt(r)} mm</b></div><div><small>LLOJI</small><b>RADIUS CEPI</b></div></div></section>"
        title='RAPORT TEKNIK — FRONT ME RADIUS'
      end
      dir=File.join(Sketchup.temp_dir,'AJ_Cabinet_Reports'); FileUtils.mkdir_p(dir)
      path=File.join(dir,"AJ_Radius_Shop_Drawing_#{Time.now.strftime('%Y%m%d_%H%M%S')}.html")
      File.binwrite(path,report_html(title,'Plan teknik për prodhim: pamje ortogonale, radius, tangjenta, hark, dimensione dhe pjesë.',body,paper).encode('UTF-8'))
      UI.openURL("file:///#{path.tr('\\','/')}")
      path
    end
  end
end
