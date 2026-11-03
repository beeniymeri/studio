# encoding: UTF-8
require 'sketchup.rb'
require 'json'

module ArmendiCabinetStudioPro
  module WardrobeDesignerPro
    extend self

    VERSION = '5.6.90'.freeze
    GEN_DICT = 'AJ_WARDROBE_DESIGNER_PRO'.freeze
    DEFAULTS = {
      'width'=>1800.0, 'height'=>2400.0, 'depth'=>600.0,
      'panel'=>18.0, 'back'=>8.0, 'front_setback'=>20.0,
      'back_clearance'=>8.0, 'side_clearance'=>1.0, 'snap'=>32.0
    }.freeze

    PRESETS = [
      {'id'=>'IND-01','name'=>'2 zona — rafte + varëse','dividers'=>[900.0],'shelves'=>[[0,5],[1,1]],'rods'=>[1]},
      {'id'=>'IND-02','name'=>'3 zona — klasik','dividers'=>[600.0,1200.0],'shelves'=>[[0,5],[1,1],[2,4]],'rods'=>[1]},
      {'id'=>'IND-03','name'=>'3 zona — sirtarë qendër','dividers'=>[600.0,1200.0],'shelves'=>[[0,5],[1,2],[2,4]],'drawers'=>[[1,4]],'rods'=>[2]},
      {'id'=>'IND-04','name'=>'4 zona — çift','dividers'=>[450.0,900.0,1350.0],'shelves'=>[[0,5],[1,1],[2,1],[3,5]],'rods'=>[1,2]},
      {'id'=>'IND-05','name'=>'Vetëm rafte — 3 zona','dividers'=>[600.0,1200.0],'shelves'=>[[0,6],[1,6],[2,6]]},
      {'id'=>'IND-06','name'=>'Varëse të gjata — 3 zona','dividers'=>[600.0,1200.0],'shelves'=>[[0,1],[1,1],[2,1]],'rods'=>[0,1,2]},
      {'id'=>'IND-07','name'=>'Walk-in — 4 zona','dividers'=>[500.0,1000.0,1500.0],'shelves'=>[[0,6],[1,2],[2,2],[3,6]],'rods'=>[1,2]},
      {'id'=>'IND-08','name'=>'Premium — sirtarë + rafte','dividers'=>[550.0,1100.0],'shelves'=>[[0,5],[1,2],[2,4]],'drawers'=>[[1,5]],'rods'=>[2]},
      {'id'=>'IND-09','name'=>'Çift — dy varëse + rafte anash','dividers'=>[480.0,900.0,1320.0],'shelves'=>[[0,6],[3,6]],'rods'=>[1,2]},
      {'id'=>'IND-10','name'=>'Linen — rafte intensive','dividers'=>[600.0,1200.0],'shelves'=>[[0,8],[1,8],[2,8]]},
      {'id'=>'IND-11','name'=>'Sirtarë qendër + varëse anash','dividers'=>[600.0,1200.0],'shelves'=>[[1,3]],'drawers'=>[[1,5]],'rods'=>[0,2]},
      {'id'=>'IND-12','name'=>'Dhoma gjumi — balanced','dividers'=>[450.0,900.0,1350.0],'shelves'=>[[0,6],[1,2],[2,2],[3,5]],'drawers'=>[[2,4]],'rods'=>[1]},
      {'id'=>'IND-13','name'=>'Pallto + këmisha + rafte','dividers'=>[600.0,1200.0],'shelves'=>[[2,6]],'rods'=>[0,1]},
      {'id'=>'IND-14','name'=>'Premium 5 zona','dividers'=>[360.0,720.0,1080.0,1440.0],'shelves'=>[[0,6],[1,2],[2,2],[3,2],[4,6]],'drawers'=>[[2,4]],'rods'=>[1,3]}
    ].freeze

    def aj
      ::AJCabinetProductionSystem
    end

    def persistent_id(entity)
      entity.respond_to?(:persistent_id) ? entity.persistent_id : entity.entityID
    rescue
      nil
    end

    def find_target(pid=nil)
      model = Sketchup.active_model
      if pid.to_i > 0 && model.respond_to?(:find_entity_by_persistent_id)
        e = model.find_entity_by_persistent_id(pid.to_i) rescue nil
        return e if e.is_a?(Sketchup::ComponentInstance) && e.valid?
      end
      e = ArmendiCabinetStudioPro.selected_cabinet rescue nil
      return e if e.is_a?(Sketchup::ComponentInstance) && e.valid?
      path = model.active_path
      if path
        e = path.to_a.reverse.find { |x| x.is_a?(Sketchup::ComponentInstance) }
        return e if e && e.valid?
      end
      nil
    rescue
      nil
    end

    def wardrobe_definition?(definition)
      return false unless definition
      text = [definition.name,
        definition.get_attribute(aj::DICT,'code',''),
        definition.get_attribute(aj::DICT,'name',''),
        definition.get_attribute(aj::DICT,'category',''),
        definition.get_attribute(aj::DICT,'cabinet_type',''),
        definition.get_attribute(aj::DICT,'source','')
      ].join(' ').downcase
      return true if text =~ /(garder|dollap|wardrobe|closet|armoire|schrank)/
      definition.get_attribute(GEN_DICT,'wardrobe_editor_enabled',false) ? true : false
    rescue
      false
    end

    def definition_dims(inst)
      d = inst.definition
      bb = d.bounds
      w = d.get_attribute(aj::DICT,'width_mm',0).to_f
      h = d.get_attribute(aj::DICT,'height_mm',0).to_f
      dep = d.get_attribute(aj::DICT,'depth_mm',0).to_f
      w = bb.width.to_mm.abs if w <= 1.0
      h = bb.height.to_mm.abs if h <= 1.0
      dep = bb.depth.to_mm.abs if dep <= 1.0
      [w,h,dep]
    rescue
      [DEFAULTS['width'],DEFAULTS['height'],DEFAULTS['depth']]
    end

    def corners(bb)
      min = bb.min; max = bb.max
      [
        [min.x,min.y,min.z],[max.x,min.y,min.z],[max.x,max.y,min.z],[min.x,max.y,min.z],
        [min.x,min.y,max.z],[max.x,min.y,max.z],[max.x,max.y,max.z],[min.x,max.y,max.z]
      ].map { |a| Geom::Point3d.new(*a) }
    end

    def root_box(entity, parent_tr)
      pts = corners(entity.bounds).map { |p| p.transform(parent_tr) }
      xs=pts.map{|p|p.x.to_mm}; ys=pts.map{|p|p.y.to_mm}; zs=pts.map{|p|p.z.to_mm}
      {'min_x'=>xs.min,'max_x'=>xs.max,'min_y'=>ys.min,'max_y'=>ys.max,'min_z'=>zs.min,'max_z'=>zs.max,
       'dx'=>(xs.max-xs.min).abs,'dy'=>(ys.max-ys.min).abs,'dz'=>(zs.max-zs.min).abs}
    rescue
      nil
    end

    def entity_role(entity)
      role = entity.get_attribute(aj::PART_DICT,'role','').to_s rescue ''
      return role unless role.empty?
      name = (entity.respond_to?(:name) ? entity.name.to_s : '').downcase
      name += ' '+entity.definition.name.to_s.downcase if entity.is_a?(Sketchup::ComponentInstance)
      return 'Divider' if name =~ /(ndarj|divider|partition|vertikal)/
      return 'Shelf' if name =~ /(raft|shelf|polic)/
      return 'Drawer' if name =~ /(sirtar|drawer|fiok)/
      return 'HardwareRail' if name =~ /(shuf|rail|hanger|varr)/
      return 'SideLeft' if name =~ /(anesore.*maj|side.*left)/
      return 'SideRight' if name =~ /(anesore.*djat|side.*right)/
      return 'Bottom' if name =~ /(fund|bottom)/
      return 'Top' if name =~ /(tavan|top)/
      return 'Back' if name =~ /(shpin|back)/
      return 'Front' if name =~ /(der|front)/
      ''
    rescue
      ''
    end

    def child_entities(entity)
      return entity.entities if entity.is_a?(Sketchup::Group)
      return entity.definition.entities if entity.is_a?(Sketchup::ComponentInstance)
      nil
    end

    def collect_part_records(entities, parent_tr=Geom::Transformation.new, depth=0, out=[])
      entities.to_a.each do |e|
        next unless e.valid?
        next unless e.is_a?(Sketchup::Group) || e.is_a?(Sketchup::ComponentInstance)
        role = entity_role(e)
        kids = child_entities(e)
        nested = kids ? kids.to_a.any? { |x| x.is_a?(Sketchup::Group) || x.is_a?(Sketchup::ComponentInstance) } : false
        direct_faces = kids ? !kids.grep(Sketchup::Face).empty? : false
        # A tagged entity is a part. Untagged container groups are traversed.
        is_part = !role.empty? || direct_faces || !nested
        if is_part
          box = root_box(e,parent_tr)
          if box
            out << {'entity'=>e,'pid'=>persistent_id(e),'depth'=>depth,'role'=>role,'box'=>box,
                    'generated'=>(e.get_attribute(aj::PART_DICT,'wardrobe_designer',false) rescue false)}
          end
        end
        if nested && role.empty?
          tr = parent_tr * e.transformation
          collect_part_records(kids,tr,depth+1,out)
        end
      end
      out
    rescue
      out
    end

    def median(values, fallback)
      a=values.compact.map(&:to_f).select{|v|v>0}.sort
      return fallback if a.empty?
      n=a.length
      n.odd? ? a[n/2] : (a[n/2-1]+a[n/2])/2.0
    end

    def infer_envelope(definition, records)
      bb=definition.bounds
      outer={'min_x'=>bb.min.x.to_mm,'max_x'=>bb.max.x.to_mm,'min_y'=>bb.min.y.to_mm,'max_y'=>bb.max.y.to_mm,'min_z'=>bb.min.z.to_mm,'max_z'=>bb.max.z.to_mm}
      by_role=records.group_by{|r|r['role'].to_s}
      left=Array(by_role['SideLeft']).min_by{|r|r['box']['min_x']}
      right=Array(by_role['SideRight']).max_by{|r|r['box']['max_x']}
      bottoms=Array(by_role['Bottom']); tops=Array(by_role['Top']); backs=Array(by_role['Back'])
      # Reference .SKP wardrobes often have generic role=Panel. Infer the carcass shell by orientation
      # before classifying the interior, so doors/handles do not corrupt the usable envelope.
      ow=[outer['max_x']-outer['min_x'],1.0].max; oh=[outer['max_z']-outer['min_z'],1.0].max; od=[outer['max_y']-outer['min_y'],1.0].max
      side_candidates=records.select{|r|b=r['box']; b['dx']<=55 && b['dz']>=oh*0.55 && b['dy']>=od*0.35}
      left ||= side_candidates.min_by{|r|(r['box']['min_x']+r['box']['max_x'])/2.0}
      right ||= side_candidates.max_by{|r|(r['box']['min_x']+r['box']['max_x'])/2.0}
      horizontal=records.select{|r|b=r['box']; b['dz']<=55 && b['dx']>=ow*0.45 && b['dy']>=od*0.30}
      bottoms=[horizontal.min_by{|r|(r['box']['min_z']+r['box']['max_z'])/2.0}].compact if bottoms.empty?
      tops=[horizontal.max_by{|r|(r['box']['min_z']+r['box']['max_z'])/2.0}].compact if tops.empty?
      if backs.empty?
        backs=records.select{|r|b=r['box']; b['dy']<=30 && b['dx']>=ow*0.45 && b['dz']>=oh*0.45}.sort_by{|r|-(r['box']['min_y']+r['box']['max_y'])/2.0}.first(1)
      end
      panel_samples=[]
      panel_samples << left['box']['dx'] if left
      panel_samples << right['box']['dx'] if right
      bottoms.each{|r|panel_samples<<r['box']['dz']}; tops.each{|r|panel_samples<<r['box']['dz']}
      t=median(panel_samples, definition.get_attribute(aj::DICT,'panel_thickness_mm',18).to_f)
      t=18.0 if t<5 || t>60
      lx=left ? left['box']['max_x'] : outer['min_x']+t
      rx=right ? right['box']['min_x'] : outer['max_x']-t
      bottom=bottoms.max_by{|r|r['box']['max_z']}
      top=tops.min_by{|r|r['box']['min_z']}
      bz=bottom ? bottom['box']['max_z'] : outer['min_z']+t
      tz=top ? top['box']['min_z'] : outer['max_z']-t
      side_y=[]
      [left,right].compact.each{|r|side_y<<[r['box']['min_y'],r['box']['max_y']]}
      fy=side_y.empty? ? outer['min_y'] : side_y.map{|a|a[0]}.max
      by=side_y.empty? ? outer['max_y'] : side_y.map{|a|a[1]}.min
      back=backs.min_by{|r|r['box']['min_y']}
      by=[by,back['box']['min_y']].min if back
      {'left'=>lx,'right'=>rx,'bottom'=>bz,'top'=>tz,'front'=>fy,'back'=>by,
       'width'=>[rx-lx,100.0].max,'height'=>[tz-bz,100.0].max,'depth'=>[by-fy,100.0].max,'panel'=>t,
       'outer'=>outer}
    end

    def classify_record(rec, env)
      role=rec['role'].to_s; b=rec['box']; t=env['panel']
      return 'divider' if role=='Divider'
      return 'shelf' if %w[Shelf ShelfFixed ShelfMovable].include?(role)
      return 'rod_ref' if role=='HardwareRail'
      return 'drawer_ref' if role=='Drawer'
      return 'reference' if %w[SideLeft SideRight Bottom Top Back Front GlassPane].include?(role)
      # Geometric fallback, only well inside the carcass. Front/back panels are excluded by orientation.
      cx=(b['min_x']+b['max_x'])/2.0; cz=(b['min_z']+b['max_z'])/2.0
      inside_x=cx>env['left']+30 && cx<env['right']-30
      inside_z=cz>env['bottom']+30 && cz<env['top']-30
      if inside_x && b['dx'] <= [45.0,t*2.2].max && b['dz'] > env['height']*0.28 && b['dy'] > env['depth']*0.30
        return 'divider'
      end
      if inside_z && b['dz'] <= [45.0,t*2.2].max && b['dx'] > 120 && b['dy'] > env['depth']*0.28
        return 'shelf'
      end
      'reference'
    end

    def scan_wardrobe(inst, keep_refs:false)
      records=collect_part_records(inst.definition.entities)
      env=infer_envelope(inst.definition,records)
      elements=[]; refs=[]; idn=0
      saved = inst.definition.get_attribute(GEN_DICT,'last_layout_json','').to_s
      if !saved.empty?
        begin
          state=JSON.parse(saved)
          if state.is_a?(Hash) && Array(state['elements']).any?
            return {'envelope'=>env,'elements'=>state['elements'],'zones'=>Array(state['zones']),'references'=>reference_payload(records,env),'records'=>(keep_refs ? records : nil),'source'=>'saved'}
          end
        rescue
        end
      end
      records.each do |r|
        kind=classify_record(r,env); b=r['box']; idn+=1
        case kind
        when 'divider'
          elements << {'id'=>"E#{idn}",'type'=>'divider','x'=>(b['min_x']-env['left']).round(2),'z'=>(b['min_z']-env['bottom']).round(2),
            'w'=>b['dx'].round(2),'h'=>b['dz'].round(2),'depth'=>[b['dy'],env['depth']].min.round(2),'locked'=>false,'source'=>'existing'}
        when 'shelf'
          elements << {'id'=>"E#{idn}",'type'=>'shelf','x'=>(b['min_x']-env['left']).round(2),'z'=>(b['min_z']-env['bottom']).round(2),
            'w'=>b['dx'].round(2),'h'=>b['dz'].round(2),'depth'=>[b['dy'],env['depth']].min.round(2),'locked'=>false,'source'=>'existing','shelf_kind'=>'fixed'}
        else
          if %w[reference rod_ref drawer_ref].include?(kind)
            refs << {'type'=>kind,'role'=>r['role'].to_s,'x'=>(b['min_x']-env['left']).round(2),'z'=>(b['min_z']-env['bottom']).round(2),
              'w'=>b['dx'].round(2),'h'=>b['dz'].round(2),'depth'=>b['dy'].round(2)}
          end
        end
      end
      {'envelope'=>env,'elements'=>dedupe_elements(elements),'zones'=>[],'references'=>refs,'records'=>(keep_refs ? records : nil),'source'=>'scan'}
    end

    def reference_payload(records,env)
      records.map do |r|
        kind=classify_record(r,env); next unless %w[reference rod_ref drawer_ref].include?(kind)
        b=r['box']; {'type'=>kind,'role'=>r['role'].to_s,'x'=>(b['min_x']-env['left']).round(2),'z'=>(b['min_z']-env['bottom']).round(2),'w'=>b['dx'].round(2),'h'=>b['dz'].round(2),'depth'=>b['dy'].round(2)}
      end.compact
    end

    def dedupe_elements(rows)
      out=[]
      rows.each do |r|
        dup=out.any?{|o|o['type']==r['type'] && (o['x'].to_f-r['x'].to_f).abs<2 && (o['z'].to_f-r['z'].to_f).abs<2 && (o['w'].to_f-r['w'].to_f).abs<3 && (o['h'].to_f-r['h'].to_f).abs<3}
        out << r unless dup
      end
      out
    end

    def bootstrap_payload(inst=nil)
      inst ||= find_target(@target_pid)
      dims=inst ? definition_dims(inst) : [DEFAULTS['width'],DEFAULTS['height'],DEFAULTS['depth']]
      scan=inst ? scan_wardrobe(inst) : nil
      env=scan ? scan['envelope'] : {'left'=>18.0,'right'=>dims[0]-18.0,'bottom'=>18.0,'top'=>dims[1]-18.0,'front'=>0.0,'back'=>dims[2]-8.0,'width'=>dims[0]-36.0,'height'=>dims[1]-36.0,'depth'=>dims[2]-8.0,'panel'=>18.0}
      {'version'=>VERSION,'target_pid'=>(inst ? persistent_id(inst) : nil),'target_name'=>(inst ? inst.definition.name.to_s : 'Asnjë dollap i selektuar'),
       'width'=>dims[0].round(1),'height'=>dims[1].round(1),'depth'=>dims[2].round(1),'envelope'=>env,
       'elements'=>(scan ? scan['elements'] : []),'zones'=>(scan ? Array(scan['zones']) : []),'references'=>(scan ? scan['references'] : []),'scan_source'=>(scan ? scan['source'] : 'none'),
       'presets'=>PRESETS,'defaults'=>DEFAULTS,
       'materials'=>(Sketchup.active_model.materials.to_a.map{|m|m.display_name.to_s}.reject(&:empty?).uniq.sort rescue []),
       'material_profile'=>(inst ? wardrobe_material_profile(inst.definition) : normalize_material_profile({})),
       'ui_settings'=>{'theme'=>Sketchup.read_default('AJStudioPro','theme','graphite'),'icon_style'=>Sketchup.read_default('AJStudioPro','icon_style','blue'),'language'=>Sketchup.read_default('AJStudioPro','language','sq')},
       'managed_doors'=>(inst ? !!inst.definition.get_attribute(GEN_DICT,'managed_doors',false) : false)}
    end

    def html
      <<~'HTML'
      <!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <style>
      :root{--bg:#e9eef4;--card:#fff;--ink:#142033;--muted:#66758a;--line:#d2dae5;--blue:#175ea8;--green:#08765f;--red:#a33b3b;--amber:#9b6800}
      *{box-sizing:border-box}body{margin:0;font:13px Segoe UI,Arial,sans-serif;background:var(--bg);color:var(--ink);overflow:hidden}.top{height:58px;background:#162338;color:#fff;display:flex;align-items:center;padding:0 16px;gap:10px}.brand{font-size:18px;font-weight:800}.pill{font-size:10px;background:#29415f;padding:5px 8px;border-radius:12px}.target{margin-left:auto;max-width:430px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#d8e2ef}.layout{height:calc(100vh - 58px);display:grid;grid-template-columns:285px 1fr 320px;gap:9px;padding:9px}.panel,.center{background:#fff;border:1px solid var(--line);border-radius:9px;overflow:auto}.panel{padding:12px}.center{display:flex;flex-direction:column;overflow:hidden}.title{font-weight:800;margin:3px 0 8px}.field{margin-bottom:8px}.field label{display:block;font-size:11px;color:var(--muted);margin-bottom:3px}.field input,.field select{height:31px;width:100%;border:1px solid #c7d1de;border-radius:6px;padding:0 7px;background:#fff}.grid2{display:grid;grid-template-columns:1fr 1fr;gap:7px}.row{display:flex;gap:6px}.row>*{flex:1}button{height:33px;border:0;border-radius:6px;font-weight:700;cursor:pointer;padding:0 9px}.blue{background:var(--blue);color:#fff}.green{background:var(--green);color:#fff}.soft{background:#e7edf5;color:#22354f}.red{background:#f4e3e3;color:#8a2f2f}.amber{background:#fff1d5;color:#754e00}.wide{width:100%}.hr{height:1px;background:var(--line);margin:11px 0}.note{font-size:11px;color:var(--muted);line-height:1.4}.head{height:46px;border-bottom:1px solid var(--line);display:flex;align-items:center;gap:8px;padding:0 11px}.badge{font-size:10px;background:#eef5ff;color:#20568e;padding:4px 7px;border-radius:10px}.dualViews{flex:1;min-height:0;display:grid;grid-template-columns:1fr 1fr;gap:6px;padding:6px;overflow:hidden}.viewPane{display:flex;flex-direction:column;min-width:0;min-height:0;border:1px solid #d5deea;border-radius:7px;overflow:hidden}.viewPane:first-child{order:2}.viewPane:last-child{order:1}.viewTitle{font-size:10px;font-weight:800;color:#284767;background:#eef4fb;padding:7px 8px;border-bottom:1px solid #d5deea}.canvas{flex:1;position:relative;min-height:250px;background:linear-gradient(#fcfdff,#f5f8fc);padding:6px}.canvas svg{width:100%;height:100%;touch-action:none}.status{height:34px;border-top:1px solid var(--line);padding:8px 11px;font-size:11px;color:var(--muted)}.carcass{fill:#f8fafc;stroke:#253b58;stroke-width:2}.ref{fill:none;stroke:#b6c0cd;stroke-width:1;stroke-dasharray:4 4;pointer-events:none}.el{cursor:move;stroke:#31506f;stroke-width:1.4}.el:hover{stroke:#0b66be;stroke-width:2}.sel{stroke:#0069c7!important;stroke-width:3!important;filter:drop-shadow(0 0 2px #8fc5ff)}.divider{fill:#cbd7e5}.shelf{fill:#aebfd4}.drawer{fill:#efd9bf}.door{fill:#dbe8f4;fill-opacity:.70;stroke:#2f6593}.drawerFiller{fill:#d8c4aa;stroke:#8b6a46;stroke-width:1.2;pointer-events:none}.rod{stroke:#7f8792;stroke-width:7;stroke-linecap:round}.label{font:12px Segoe UI;font-weight:700;fill:#18324e;stroke:#ffffff;stroke-width:3px;paint-order:stroke;stroke-linejoin:round;pointer-events:none}.dim{font:12px Segoe UI;fill:#253b58}.bay{fill:transparent;cursor:crosshair;stroke:transparent;stroke-width:1}.bay:hover{fill:#eaf4ff66}.bay.active{fill:#dceeff66;stroke:#3a79b7;stroke-dasharray:6 4}.toolbar{display:flex;gap:5px;flex-wrap:wrap}.toolbar button{height:31px;font-size:11px;border:1px solid #d2dce8;box-shadow:0 1px 2px #1c31470d;transition:background .12s,border-color .12s,transform .12s}.toolbar button:hover{background:#dcecff;border-color:#8db8e2;transform:translateY(-1px)}.selectedCard{border:1px solid var(--line);border-radius:8px;padding:9px;background:#f8fafc}.warn{border-left:3px solid #d19116;padding-left:7px}.metric{display:grid;grid-template-columns:1fr 1fr;gap:6px}.metric div{background:#f3f6fa;padding:7px;border-radius:6px}.metric b{display:block;font-size:15px}.metric span{font-size:10px;color:var(--muted)}.zonebox{border:1px solid #bfd0e2;background:#f7fbff;border-radius:8px;padding:9px;margin-top:7px}.zonehead{display:flex;align-items:center;justify-content:space-between;margin-bottom:7px}.zonehead b{font-size:13px}.mini{height:27px!important;font-size:10px!important}.toggle{display:flex;align-items:center;gap:6px;font-size:11px;color:var(--muted)}.toggle input{width:auto;height:auto}.accent{background:#edf6ff;border:1px solid #c8dff4;border-radius:7px;padding:8px}.sectionTag{font-size:10px;font-weight:800;color:#2d5c88;text-transform:uppercase;letter-spacing:.4px;margin:8px 0 5px}
.quickOverlay{display:none;position:fixed;inset:0;background:#101c2bcc;z-index:1000;align-items:center;justify-content:center;padding:18px}.quickOverlay.show{display:flex}.quickDialog{width:min(760px,96vw);max-height:92vh;overflow:auto;background:#fff;border-radius:12px;box-shadow:0 22px 70px #0006;border:1px solid #cbd5e1}.quickHead{position:sticky;top:0;background:#17263b;color:#fff;padding:14px 18px;display:flex;align-items:center;justify-content:space-between;z-index:2}.quickBody{padding:16px}.quickGrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px}.quickField label{display:block;font-size:11px;color:#5b6879;margin-bottom:4px}.quickField input,.quickField select{width:100%;height:34px;border:1px solid #c5cfdb;border-radius:6px;padding:0 8px;background:white}.quickFoot{position:sticky;bottom:0;background:#f4f7fb;padding:12px 16px;display:flex;gap:8px;justify-content:flex-end;border-top:1px solid #d9e1eb}.dimEdit{cursor:pointer;fill:#075da8;font-weight:800;text-decoration:underline;pointer-events:all}.dimEdit:hover{fill:#b36a00}
.matbtn{background:#6a4da0;color:#fff}.modal{display:none;position:fixed;inset:0;background:#0b1422aa;z-index:9999;align-items:center;justify-content:center;padding:24px}.modal.show{display:flex}.modalCard{width:min(900px,94vw);max-height:90vh;overflow:auto;background:#fff;border-radius:12px;box-shadow:0 24px 70px #0007}.modalHead{height:54px;background:#17283f;color:#fff;display:flex;align-items:center;padding:0 16px;font-weight:800;font-size:16px}.modalBody{padding:14px}.matGrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px}.matGroup{border:1px solid #d7e0eb;border-radius:8px;padding:9px;background:#f9fbfd}.matGroup b{display:block;margin-bottom:6px}.modalFoot{display:flex;gap:8px;padding:12px 14px;border-top:1px solid #d7e0eb;justify-content:flex-end}.materialSummary{font-size:10px;color:#5f6f82;background:#f2f6fa;border-radius:6px;padding:7px;margin:6px 0 8px}.optionGrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;margin:7px 0}.optionCard{box-shadow:0 2px 7px #182d4610;transition:transform .14s ease,box-shadow .14s ease,border-color .14s ease;height:auto;min-height:88px;border:1px solid #cbd6e4;background:#f8fbff;border-radius:8px;padding:6px;color:#1e3048;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px}.optionCard:hover{border-color:#2b75b9;background:#eef7ff}.optionCard svg{width:66px;height:42px;filter:drop-shadow(0 2px 2px #1473bf26) hue-rotate(145deg) saturate(1.35)}.optionCard svg rect[fill],.optionCard svg path[stroke]{transition:all .15s}.optionCard:not(:last-child) svg{filter:drop-shadow(0 2px 3px #1473bf22)}.optionCard:hover svg{filter:drop-shadow(0 3px 4px #1473bf38) hue-rotate(145deg) saturate(1.4)}.optionCard:last-child svg{filter:drop-shadow(0 1px 2px #b84b4b30) hue-rotate(0deg) saturate(1.05)}.optionCard.active svg{filter:drop-shadow(0 0 4px #1687e8aa) hue-rotate(145deg) saturate(1.4)}.optionCard.active{border-color:#1687e8;background:linear-gradient(145deg,#eaf6ff,#d8edff);box-shadow:0 0 0 2px #1687e822,0 6px 16px #1473bf24}.toolbar button{border-color:#c5dcf4;background:linear-gradient(180deg,#f7fbff,#e9f4ff);color:#174a7d}.toolbar button:focus{outline:2px solid #1687e8;outline-offset:1px}.optionCard:hover{transform:translateY(-1px);box-shadow:0 5px 13px #182d4620;border-color:#6da4d8}.optionCard.active{box-shadow:0 0 0 2px #1473bf22,0 5px 14px #1473bf20}.optionCard b{font-size:11px}.optionCard span{font-size:9px;color:#66758a}.optionCard.active{border:2px solid #1473bf;background:#e6f4ff}.placeHint{padding:8px;border-radius:7px;background:#fff3d8;color:#714d05;font-size:11px;line-height:1.4;display:none}.placeHint.show{display:block}.placePreview{fill:#2c91e8;fill-opacity:.55;stroke:#0872c8;stroke-width:2;stroke-dasharray:5 3;pointer-events:none}
      </style></head><body>
      <div class="top"><div class="brand">GARDEROBA PRO — INDUSTRIAL EDITOR</div><div class="pill">MODEL REAL → CAD</div><div class="pill">EDIT ME MAUS</div><div class="pill">APLIKO NË FUND</div><div id="target" class="target">...</div></div>
      <div class="layout">
        <div class="panel">
          <button class="green wide" onclick="openNewWizard()">+ KRIJO DOLLAP TË RI</button>
          <button class="soft wide" style="margin-top:6px" onclick="open3DView()">↻ PAMJA 3D — ORBIT / ZOOM / QENDËR</button>
          <div class="note" style="margin:6px 0">Krijo CAD pa zgjedhur korpus. Përgatit projektin para se të krijosh modelin 3D.</div>
          <div class="title">Dollapi i zgjedhur</div><div class="metric"><div><b id="mw">0</b><span>W mm</span></div><div><b id="mh">0</b><span>H mm</span></div><div><b id="md">0</b><span>D mm</span></div><div><b id="mi">0</b><span>brendësi W</span></div></div>
          <div class="hr"></div><div class="title">Lexim / Preset</div><div class="field"><select id="preset"></select></div><div class="row"><button class="soft" onclick="loadPreset()">Apliko preset</button><button class="soft" onclick="refreshTarget()">Lexo modelin</button></div>
          <div class="hr"></div><div class="title">Shto element</div><div class="toolbar"><button class="soft" onclick="startPlacement('divider')">+ Ndarje V</button><button class="soft" onclick="addShelf()">+ Raft</button><button class="soft" onclick="addShelfSeries()">+ Seri raftesh</button><button class="soft" onclick="addDrawers()">+ Sirtarë</button><button class="soft" onclick="addRod()">+ Shufër</button><button class="soft" onclick="addDoor()">+ Derë</button><button class="soft" onclick="addDoorsInBay()">+ Dyer në zonë</button><button class="soft" onclick="startPlacement('filler_left')">▏ Llajsne majtas</button><button class="soft" onclick="startPlacement('filler_right')">▕ Llajsne djathtas</button><button class="soft" onclick="startPlacement('filler_top')">━ Llajsne lart</button><button class="soft" onclick="startPlacement('foot')">● Këmbë</button></div>
          <div class="grid2" style="margin-top:8px"><div class="field"><label>Seri raftesh — copa</label><input id="seriesCount" type="number" min="1" max="20" value="5"></div><div class="field"><label>Sirtarë — copa</label><input id="drawerCount" type="number" min="1" max="10" value="4"></div><div class="field"><label>Dyer në zonë — copa</label><input id="doorCount" type="number" min="1" max="12" value="2"></div><div class="field"><label>Hap mes dyerve (mm)</label><input id="doorGap" type="number" value="2"></div></div>
          <div class="title" style="margin-top:10px">Zgjidh me pamje dhe vendos me maus</div>
          <div class="optionGrid">
            <button class="optionCard" id="optShelf" onclick="startPlacement('shelf')"><svg viewBox="0 0 100 60" aria-hidden="true"><rect x="22" y="4" width="56" height="52" rx="2" fill="#eef2f6" stroke="#63778e" stroke-width="2"/><path d="M24 18H76 M24 31H76 M24 44H76" stroke="#b58c58" stroke-width="5"/><path d="M27 20H73 M27 33H73 M27 46H73" stroke="#e7d0ac" stroke-width="2"/></svg><b>Raft me maus</b><span>Kliko lartësinë</span></button>
            <button class="optionCard" id="optSeries" onclick="startPlacement('series')"><svg viewBox="0 0 100 60" aria-hidden="true"><rect x="22" y="4" width="56" height="52" rx="2" fill="#eef2f6" stroke="#63778e" stroke-width="2"/><path d="M24 12H76 M24 21H76 M24 30H76 M24 39H76 M24 48H76" stroke="#b58c58" stroke-width="4"/></svg><b>Seri raftesh</b><span>Numër + shpërndarje</span></button>
            <button class="optionCard" id="optDrawer" onclick="startPlacement('drawer')"><svg viewBox="0 0 100 60" aria-hidden="true"><rect x="22" y="4" width="56" height="52" rx="2" fill="#eef2f6" stroke="#63778e" stroke-width="2"/><rect x="25" y="29" width="50" height="10" rx="1" fill="#e5c7a4" stroke="#99764e"/><rect x="25" y="42" width="50" height="10" rx="1" fill="#e5c7a4" stroke="#99764e"/><path d="M45 34H55 M45 47H55" stroke="#66513b" stroke-width="2"/></svg><b>Sirtarë</b><span>Bllok me numër të zgjedhur</span></button>
            <button class="optionCard" id="optRod" onclick="startPlacement('rod')"><svg viewBox="0 0 100 60" aria-hidden="true"><rect x="22" y="4" width="56" height="52" rx="2" fill="#eef2f6" stroke="#63778e" stroke-width="2"/><path d="M30 18H70" stroke="#737d89" stroke-width="6" stroke-linecap="round"/><path d="M35 18V29 M48 18V29 M61 18V29" stroke="#8793a0" stroke-width="2"/></svg><b>Shufër rrobash</b><span>Pozicion me klikim</span></button>
            <button class="optionCard" id="optDivider" onclick="startPlacement('divider')"><svg viewBox="0 0 100 60" aria-hidden="true"><rect x="22" y="4" width="56" height="52" rx="2" fill="#eef2f6" stroke="#63778e" stroke-width="2"/><rect x="48" y="5" width="5" height="50" fill="#b8c7d8" stroke="#63778e"/></svg><b>Ndarje vertikale</b><span>Vendos gjerësinë</span></button>
            <button class="optionCard" onclick="cancelPlacement()"><svg viewBox="0 0 100 60" aria-hidden="true"><circle cx="50" cy="30" r="22" fill="#f8e5e5" stroke="#b84b4b" stroke-width="2"/><path d="M39 19L61 41 M61 19L39 41" stroke="#b84b4b" stroke-width="5" stroke-linecap="round"/></svg><b>Anulo vendosjen</b><span>Kthehu te përzgjedhja</span></button>
          </div>
          <div class="grid2"><div class="field"><label>Sasia automatike</label><input id="placeCount" type="number" min="1" max="24" value="5"></div><div class="field"><label>Distanca nga fundi (mm)</label><input id="placeBottom" type="number" min="0" value="100"></div><div class="field"><label>Distanca nga lart (mm)</label><input id="placeTop" type="number" min="0" value="100"></div><div class="field"><label>Hapësira e dëshiruar (mm)</label><input id="placeGap" type="number" min="0" value="250"></div></div>
          <label class="toggle"><input id="placeAuto" type="checkbox" checked> Shpërndaji automatikisht në mënyrë proporcionale</label>
          <div id="placeHint" class="placeHint"></div>
          <div class="hr"></div><div class="title">Rregulla industriale</div>
          <div class="grid2"><div class="field"><label>Snap / hap (mm)</label><select id="snap"><option>1</option><option>5</option><option>10</option><option selected>32</option><option>50</option></select></div><div class="field"><label>Setback fronti (mm)</label><input id="frontSetback" type="number" value="20"></div><div class="field"><label>Hapësirë shpina (mm)</label><input id="backClearance" type="number" value="8"></div><div class="field"><label>Clearance anësor rafti (mm)</label><input id="sideClearance" type="number" value="1"></div></div>
          <label class="toggle"><input id="manageDoors" type="checkbox"> Menaxho/ZËVENDËSO frontet ekzistuese me dyert që krijoj në CAD kur shtyp APLIKO</label><div class="row" style="margin:6px 0"><button class="soft" onclick="importDoorsFromRefs()">Merr dyert ekzistuese në CAD</button></div><div class="note warn">Pa këtë shenjë, dyert ekzistuese mbrohen. Kur e aktivizon, frontet ekzistuese zëvendësohen vetëm me dyert CAD që ke krijuar.</div>
          <div class="hr"></div><button class="matbtn wide" onclick="openMaterialEditor()">MATERIALET E GARDEROBËS</button><div id="materialSummary" class="materialSummary">Materialet: AUTO / materialet aktuale</div><div style="height:6px"></div><button class="blue wide" onclick="applyModel()">APLIKO NDRYSHIMET NË MODEL</button><div style="height:6px"></div><button class="green wide" onclick="createNew()">KRIJO GARDEROBË TË RE NGA KY CAD</button><div style="height:6px"></div><div class="row"><button class="soft" onclick="saveWardrobeDraft()">RUAJ DRAFT CAD</button><button class="soft" onclick="loadWardrobeDraft()">HAP DRAFT CAD</button></div><div style="height:6px"></div><button class="red wide" onclick="resetFromModel()">ANULO NDRYSHIMET — RILEXO MODEL</button>
          <div class="hr"></div><div class="note"><b>Performance Engine:</b> preview punon vetëm në SVG. SketchUp nuk rindërtohet gjatë drag/editimit; gjeometria shkruhet vetëm një herë te APLIKO.</div>
        </div>
        <div class="center"><div class="head"><b>CAD Preview — pamje e dyfishtë</b><button class="blue mini" onclick="open3DView()">PAMJA 3D</button><span id="sourceBadge" class="badge">...</span><span class="badge">Majtas: brendësia • Djathtas: fasada • Rrota e mausit: ZOOM</span><span id="bayBadge" class="badge">Zona 1</span><button class="soft mini" onclick="exportWardrobePdf()">RUAJ PAMJEN PDF</button></div><div class="dualViews"><section class="viewPane"><div class="viewTitle">ANA E DJATHTË — BRENDA / DIMENSIONE EDITUESE</div><div class="canvas"><svg id="svg" viewBox="0 0 920 680" preserveAspectRatio="xMidYMid meet"></svg></div></section><section class="viewPane"><div class="viewTitle">ANA E MAJTË — JASHTË / DYER</div><div class="canvas"><svg id="outerSvg" viewBox="0 0 920 680" preserveAspectRatio="xMidYMid meet"></svg></div><div class="note" style="padding:0 10px 8px">Pamja e jashtme përditësohet me dimensionet dhe konfigurimin e dyerve.</div></section></div><div id="status" class="status">Gati.</div></div>
        <div class="panel">
          <div class="title">Elementi i zgjedhur</div><div id="noneSel" class="note">Kliko një ndarje, raft, sirtar, shufër ose derë në CAD. Kliko hapësirën bosh për të zgjedhur zonën ku do të shtosh elemente.</div>
          <div id="editCard" class="selectedCard" style="display:none">
            <div class="field"><label>Lloji</label><input id="etype" disabled></div>
            <div class="grid2">
              <div class="field"><label>X nga majtas (mm)</label><input id="ex" type="number"></div>
              <div class="field"><label>Z nga fundi (mm)</label><input id="ez" type="number"></div>
              <div class="field"><label>Gjerësi / gjatësi (mm)</label><input id="ew" type="number"></div>
              <div class="field"><label>Lartësi / trashësi (mm)</label><input id="eh" type="number"></div>
              <div class="field"><label>Thellësi (mm)</label><input id="ed" type="number"></div>
              <div class="field"><label>Trashësi paneli (mm)</label><input id="et" type="number"></div>
            </div>
            <div id="drawerField" style="display:none">
              <div class="sectionTag">Sirtari — parametra industrialë</div>
              <div class="grid2">
                <div class="field"><label>Numri i sirtarëve</label><input id="ecount" type="number" min="1" max="12"></div>
                <div class="field"><label>Ndërtimi</label><select id="drawerMode"><option value="full_box">Sirtarë me kuti të brendshme + fronte</option><option value="fronts_only">Vetëm fronte</option><option value="side_panels">Sirtarë + fronte + 2 panele anësore (pa korpus të jashtëm)</option></select></div>
                <div class="field"><label>Thellësia e kutisë (mm)</label><input id="eDrawerBoxDepth" type="number"></div>
                <div class="field"><label>Lartësia e anës së kutisë (mm)</label><input id="eDrawerSideH" type="number"></div>
                <div class="field"><label>Trashësia e ANËSOREVE të kutisë (mm)</label><input id="eDrawerSideT" type="number"></div>
                <div class="field"><label>Trashësia e PRAPËS së kutisë (mm)</label><input id="eDrawerBackT" type="number"></div>
                <div class="field"><label>Trashësia e FUNDIT të kutisë (mm)</label><input id="eDrawerBottomT" type="number"></div>
                <div class="field"><label>Materiali i KAPAKËVE / FRONTEVE</label><select id="eDrawerFrontMaterial"><option value="">AUTO — materiali i frontit</option></select></div>
                <div class="field"><label>Clearance shina / anë (mm)</label><input id="eDrawerRunner" type="number"></div>
                <div class="field"><label>Panel shtesë MAJTAS — gjerësi (mm)</label><input id="eDrawerLeftPanel" type="number"></div>
                <div class="field"><label>Panel shtesë DJATHTAS — gjerësi (mm)</label><input id="eDrawerRightPanel" type="number"></div>
                <div class="field"><label>Hap mes fronteve (mm)</label><input id="eDrawerGap" type="number"></div><div class="field"><label>Fronti i sirtarit BRENDA nga fasada (mm)</label><input id="eDrawerFrontInset" type="number"></div><div class="field"><label>KUTIA e sirtarit BRENDA nga fasada (mm)</label><input id="eDrawerBoxInset" type="number"></div>
                <div class="field"><label>Lartësitë e fronteve (p.sh. 140,180,220)</label><input id="eDrawerHeights" type="text"></div>
              </div>
            </div>
            <div id="doorField" style="display:none">
              <div class="sectionTag">Dera — pozicionim i lirë / me maus</div>
              <div class="grid2">
                <div class="field"><label>Fut derën BRENDA nga fasada (mm)</label><input id="eDoorInset" type="number"></div>
                <div class="field"><label>Hapja</label><select id="eDoorOpening"><option value="left">Majtas</option><option value="right">Djathtas</option><option value="fixed">Fikse</option></select></div>
              </div>
              <div class="note">Dera lëviz me maus në X/Z. Dimensionet W/H mund t'i shkruash manualisht. APLIKO e krijon si komponent real Front për Cut List/Nesting.</div>
            </div>
            <div id="rodField" style="display:none">
              <div class="sectionTag">Shufra — dimensione</div>
              <div class="grid2">
                <div class="field"><label>Distanca nga fronti (mm)</label><input id="eRodY" type="number"></div>
                <div class="field"><label>Diametri / seksioni (mm)</label><input id="eRodDia" type="number"></div>
              </div>
            </div>
            <div class="field" id="shelfKindField" style="display:none"><label>Lloji i raftit</label><select id="shelfKind"><option value="fixed">Fiks</option><option value="movable">I lëvizshëm / 32 mm</option></select></div>
            <div class="field"><label>Pozicioni nga LART (mm)</label><div class="row"><input id="etop" type="number"><button class="soft" onclick="setSelectedFromTop()">Vendos nga lart</button></div></div>
            <div class="row"><button class="green" onclick="updateSelected()">Ruaj dimensionet në CAD</button><button class="soft" onclick="duplicateSelected()">Dubliko</button></div><div style="height:6px"></div>
            <div class="row"><button class="amber" onclick="toggleLock()" id="lockBtn">Kyç</button><button class="red" onclick="deleteSelected()">Fshi</button></div>
          </div>
          <div class="hr"></div><div class="title">Zona aktive — INDUSTRIAL</div>
          <div class="zonebox"><div class="zonehead"><b id="zoneTitle">Zona 1</b><span class="badge">HIERARKI INDUSTRIALE</span></div>
            <div class="sectionTag">Dimensionet e zonës / nën-zonës</div>
            <div class="grid2">
              <div class="field"><label>X / Majtas (mm)</label><input id="bayX" type="number"></div>
              <div class="field"><label>Z / Nga fundi (mm)</label><input id="bayZ" type="number"></div>
              <div class="field"><label>Gjerësi (mm)</label><input id="bayW" type="number"></div>
              <div class="field"><label>Lartësi (mm)</label><input id="bayH" type="number"></div>
            </div>
            <div class="row"><button class="soft" onclick="updateBayDimensions()">Apliko dimensionet</button><button class="soft" onclick="centerActiveBay()">Qendro në prind</button></div>

            <div class="sectionTag">Ndaje zonën në NËN-ZONA</div>
            <div class="grid2">
              <div class="field"><label>Drejtimi</label><select id="zoneSplitAxis"><option value="v">Vertikalisht</option><option value="h">Horizontalisht</option></select></div>
              <div class="field"><label>Sa nën-zona</label><input id="zoneSplitCount" type="number" min="2" max="10" value="2"></div>
              <div class="field"><label>Mënyra e ndarjes</label><select id="zoneSplitMode"><option value="equal">Baras</option><option value="custom">Dimensione fikse CSV</option></select></div>
              <div class="field"><label>Dimensionet CSV (mm)</label><input id="zoneSplitSizes" type="text" placeholder="p.sh. 600,450,714"></div>
              <div class="field"><label>Min. gjerësi (mm)</label><input id="minBayW" type="number" value="220"></div>
              <div class="field"><label>Min. lartësi (mm)</label><input id="minBayH" type="number" value="180"></div>
            </div>
            <div class="row"><button class="blue" onclick="splitActiveBay()">NDAJE ZONËN</button><button class="green" onclick="mergeParentZones()">BASHKO NË 1 ZONË</button></div>
            <label class="toggle"><input id="zoneMergeKeepContents" type="checkbox" checked> Gjatë bashkimit ruaj raftet, sirtarët, dyert dhe shufrat</label>
            <div class="row"><button class="soft mini" onclick="mergeZoneWithSibling(-1)">Bashko me zonën majtas/poshtë</button><button class="soft mini" onclick="mergeZoneWithSibling(1)">Bashko me zonën djathtas/sipër</button></div>
            <div class="note">Ndarja mund të jetë baras ose me dimensione fikse. Bashkimi i nën-zonave ruan përmbajtjen si parazgjedhje dhe heq vetëm kufijtë e krijuar nga hierarkia e zonave.</div>

            <div class="sectionTag">Rafte për ZONËN E SELEKTUAR</div>
            <div class="grid2">
              <div class="field"><label>Numri i rafteve</label><input id="zoneShelfCount" type="number" min="0" max="24" value="5"></div>
              <div class="field"><label>Lloji</label><select id="zoneShelfKind"><option value="movable">I lëvizshëm — 32 mm</option><option value="fixed">Fiks</option></select></div>
              <div class="field"><label>Rafti i PARË nga LART e zonës (mm)</label><input id="zoneShelfTop" type="number" value="250"></div>
              <div class="field"><label>Rafti i FUNDIT nga POSHTË e zonës (mm)</label><input id="zoneShelfBottom" type="number" value="220"></div>
              <div class="field"><label>Distancë fikse / pitch (mm)</label><input id="zoneShelfPitch" type="number" value="320"></div>
              <div class="field"><label>Shpërndarja</label><select id="zoneShelfMode"><option value="equal">Baras mes parë/fundit</option><option value="pitch">Me distancë fikse</option></select></div>
              <div class="field"><label>Trashësia (mm)</label><input id="zoneShelfT" type="number" value="18"></div>
              <div class="field"><label>Thellësia (mm, 0=Auto)</label><input id="zoneShelfD" type="number" value="0"></div>
            </div>
            <label class="toggle"><input id="zoneShelfMakeZones" type="checkbox"> Ktheje çdo hapësirë mes rafteve në nën-zonë të editueshme</label>
            <div class="row"><button class="blue" onclick="applyZoneShelves()">APLIKO RAFTE NË ZONË</button><button class="soft" onclick="removeZoneType('shelf')">Hiq raftet</button></div>

            <div class="sectionTag">Sirtarë — INDUSTRIAL</div>
            <div class="grid2">
              <div class="field"><label>Numri sirtarëve</label><input id="zoneDrawerCount" type="number" min="1" max="12" value="4"></div>
              <div class="field"><label>Fillimi nga POSHTË e zonës (mm)</label><input id="zoneDrawerBottom" type="number" value="0"></div>
              <div class="field"><label>Lartësia totale e bllokut (mm) — p.sh. 450 = fiks 450 mm</label><input id="zoneDrawerH" type="number" value="720"></div>
              <div class="field"><label>Tipi</label><select id="zoneDrawerMode"><option value="full_box">Sirtarë me kuti të brendshme + fronte</option><option value="fronts_only">Vetëm fronte</option><option value="side_panels">Sirtarë + fronte + 2 panele anësore (pa korpus të jashtëm)</option></select></div>
              <div class="field"><label>Panelet anësore pa korpus — trashësia (mm)</label><input id="zoneDrawerPanelT" type="number" min="6" max="60" value="36"></div>
              <div class="field"><label>Panelet anësore — thellësia (mm)</label><input id="zoneDrawerPanelD" type="number" min="100" value="450"></div>
              <div class="field"><label>Panelet anësore — lartësia (mm)</label><input id="zoneDrawerPanelH" type="number" min="80" value="600"></div>
              <div class="field"><label>Sirtarë — zgjedhje e shpejtë</label><select onchange="document.getElementById('zoneDrawerCount').value=this.value"><option value="3">3 sirtarë</option><option value="4" selected>4 sirtarë</option><option value="5">5 sirtarë</option><option value="6">6 sirtarë</option><option value="7">7 sirtarë</option></select></div>
              <div class="field"><label>Panel shtesë MAJTAS — gjerësi (mm), trashësi 18</label><input id="zoneDrawerLeft" type="number" value="0"></div>
              <div class="field"><label>Panel shtesë DJATHTAS — gjerësi (mm), trashësi 18</label><input id="zoneDrawerRight" type="number" value="0"></div>
              <div class="field"><label>Thellësia e KUTISË (mm, 0=Auto)</label><input id="zoneDrawerDepth" type="number" value="0"></div>
              <div class="field"><label>Lartësia e anës së kutisë (mm)</label><input id="zoneDrawerSideH" type="number" value="120"></div>
              <div class="field"><label>Trashësia ANËSOREVE të kutisë (mm)</label><input id="zoneDrawerSideT" type="number" value="16"></div>
              <div class="field"><label>Trashësia PRAPËS së kutisë (mm)</label><input id="zoneDrawerBackT" type="number" value="16"></div>
              <div class="field"><label>Trashësia FUNDIT të kutisë (mm)</label><input id="zoneDrawerBottomT" type="number" value="8"></div>
              <div class="field"><label>Materiali KAPAKËVE / FRONTEVE</label><select id="zoneDrawerFrontMaterial"><option value="">AUTO — materiali i frontit</option></select></div>
              <div class="field"><label>Clearance shina / anë (mm)</label><input id="zoneDrawerRunner" type="number" value="12.5"></div>
              <div class="field"><label>Hap mes fronteve (mm)</label><input id="zoneDrawerGap" type="number" value="3"></div><div class="field"><label>Frontet e sirtarit brenda nga fasada (mm)</label><input id="zoneDrawerFrontInset" type="number" value="50"></div><div class="field"><label>Kutia e sirtarit brenda nga fasada (mm)</label><input id="zoneDrawerBoxInset" type="number" value="50"></div>
              <div class="field"><label>Lartësitë e fronteve (CSV; bosh=Auto)</label><input id="zoneDrawerHeights" type="text" placeholder="p.sh. 140,180,180,220"></div>
            </div>
            <div class="note">Kutia e sirtarit ka trashësi të ndara për anësoret, prapën dhe fundin. Kapakëve/fronteve mund t'u caktohet material veçmas. Të gjitha kalojnë në Cut List / Optimizer / Kantim.</div>
            <div class="row"><button class="blue" onclick="applyZoneDrawers()">APLIKO SIRTARË NË ZONË</button><button class="soft" onclick="removeZoneType('drawer')">Hiq sirtarët</button></div>

            <div class="sectionTag">Dyer / fronte për ZONËN E SELEKTUAR</div>
            <div class="grid2">
              <div class="field"><label>Numri i dyerve</label><input id="zoneDoorCount" type="number" min="1" max="12" value="2"></div>
              <div class="field"><label>Hap mes dyerve (mm)</label><input id="zoneDoorGap" type="number" value="2"></div>
              <div class="field"><label>Nga LART e zonës (mm)</label><input id="zoneDoorTop" type="number" value="0"></div>
              <div class="field"><label>Nga POSHTË e zonës (mm)</label><input id="zoneDoorBottom" type="number" value="0"></div>
              <div class="field"><label>Trashësia e frontit (mm)</label><input id="zoneDoorT" type="number" value="18"></div>
              <div class="field"><label>Fut brenda nga fasada (mm)</label><input id="zoneDoorInset" type="number" value="0"></div>
            </div>
            <div class="row"><button class="blue" onclick="applyZoneDoors()">APLIKO DYER NË ZONË</button><button class="soft" onclick="removeZoneType('door')">Hiq dyert CAD</button></div>
            <div class="note">Mund ta kapësh secilën derë me maus dhe ta vendosësh ku do. Për zëvendësim të dyerve ekzistuese aktivizo opsionin majtas.</div>

            <div class="sectionTag">Varëse / shufra me dimensione</div>
            <div class="grid2">
              <div class="field"><label>Shufra</label><select id="zoneRodCount"><option value="1">1 shufër</option><option value="2">2 shufra</option></select></div>
              <div class="field"><label>Shufra 1 — nga LART e zonës (mm)</label><input id="zoneRodTop1" type="number" value="350"></div>
              <div class="field"><label>Shufra 2 — nga LART e zonës (mm)</label><input id="zoneRodTop2" type="number" value="1200"></div>
              <div class="field"><label>Largësia nga MAJTAS (mm)</label><input id="zoneRodLeft" type="number" value="35"></div>
              <div class="field"><label>Largësia nga DJATHTAS (mm)</label><input id="zoneRodRight" type="number" value="35"></div>
              <div class="field"><label>Gjatësia manuale (0=Auto)</label><input id="zoneRodLength" type="number" value="0"></div>
              <div class="field"><label>Distanca nga fronti (mm)</label><input id="zoneRodY" type="number" value="280"></div>
              <div class="field"><label>Diametri / seksioni (mm)</label><input id="zoneRodDia" type="number" value="25"></div>
            </div>
            <div class="row"><button class="blue" onclick="applyZoneRods()">APLIKO VARËSE NË ZONË</button><button class="soft" onclick="removeZoneType('rod')">Hiq varëset</button></div>

            <div class="sectionTag">Raft fiks sipër varëses</div>
            <div class="grid2"><div class="field"><label>Rafti nga LART e zonës (mm)</label><input id="zoneTopShelfOffset" type="number" value="250"></div><div class="field"><label>Trashësia (mm)</label><input id="zoneTopShelfT" type="number" value="18"></div></div>
            <div class="row"><button class="soft" onclick="applyZoneTopShelf()">Vendos raft fiks sipër</button><button class="soft" onclick="addShelfAtExactTop()">+ Raft me distancë nga lart</button></div>

            <div class="sectionTag">Module të gatshme</div>
            <div class="field"><select id="zonePreset"><option value="shelves">Vetëm rafte</option><option value="long_hang">Varëse e gjatë + raft sipër</option><option value="double_hang">Dy varëse + raft sipër</option><option value="drawers_hang">Sirtarë poshtë + varëse sipër</option><option value="drawers_shelves">Sirtarë poshtë + rafte sipër</option><option value="linen">Linen — shumë rafte</option></select></div>
            <button class="green wide" onclick="applyZonePreset()">APLIKO MODUL INDUSTRIAL NË ZONË</button>
            <div class="hr"></div><div class="row"><button class="soft" onclick="copyZone()">Kopjo zonën</button><button class="soft" onclick="pasteZone()">Ngjit në zonë</button><button class="red" onclick="clearBay()">Pastro zonën</button></div>
          </div>
          <div class="hr"></div><div class="title">Komanda të elementit</div><div class="row"><button class="soft" onclick="nudge(-1,0)">←</button><button class="soft" onclick="nudge(1,0)">→</button><button class="soft" onclick="nudge(0,1)">↑</button><button class="soft" onclick="nudge(0,-1)">↓</button></div><div class="note" style="margin-top:6px">Rafti tërhiqet lirshëm me maus në hap 1 mm. Mbaj <b>SHIFT</b> gjatë drag-ut për Snap 5/10/32/50 mm. Butonat ← ↑ ↓ → përdorin hapin Snap.</div>
          <div class="hr"></div><div class="title">Kalkulim</div><div class="metric"><div><b id="mc">0</b><span>elemente</span></div><div><b id="ms">0</b><span>rafte</span></div><div><b id="mv">0</b><span>ndarje V</span></div><div><b id="mx">0</b><span>sirtarë</span></div></div>
        </div>
      </div>
      <div id="newWardrobeModal" class="modal" onclick="if(event.target===this)closeNewWizard()">
        <div class="modalCard" style="max-width:740px">
          <div class="modalHead">GARDEROBA PRO — KRIJO NGA ZERO</div>
          <div class="modalBody">
            <div class="note">Konfiguro dimensionet dhe zonat. Butoni PËRGATIT CAD krijon vetëm projektin paraprak; modeli SketchUp krijohet kur klikon KRIJO NGA KY CAD.</div>
            <div class="sectionTag">Përmasat dhe konstrukcioni</div>
            <div class="grid2">
              <div class="field"><label>Gjerësia (mm)</label><input id="newW" type="number" min="400" max="6000" value="1800"></div>
              <div class="field"><label>Lartësia (mm)</label><input id="newH" type="number" min="700" max="4000" value="2400"></div>
              <div class="field"><label>Thellësia (mm)</label><input id="newD" type="number" min="300" max="1200" value="600"></div>
              <div class="field"><label>Trashësia e panelit (mm)</label><input id="newT" type="number" min="8" max="40" value="18"></div>
              <div class="field"><label>Numri i zonave</label><select id="newZones"><option value="1">1 zonë — pa ndarje vertikale</option><option value="2">2 zona</option><option value="3" selected>3 zona</option><option value="4">4 zona</option><option value="5">5 zona</option></select></div>
              <div class="field"><label>Lloji i dyerve</label><select id="newDoors"><option value="hinged">Me bagllama</option><option value="sliding">Rrëshqitëse — 2 panele + shina</option><option value="glass">Xham + kornizë alumini</option><option value="none">Pa dyer</option></select></div>
              <div class="field"><label>Numri i fronteve</label><select id="newDoorCount"><option selected>1</option><option>2</option><option>3</option><option>4</option><option>5</option><option>6</option></select></div>
              <div class="field"><label>Gap anësor majtas/djathtas (mm)</label><input id="newDoorSideGap" type="number" min="0" max="30" step="0.5" value="3"></div>
              <div class="field"><label>Gap ndërmjet fronteve (mm)</label><input id="newDoorCenterGap" type="number" min="0" max="30" step="0.5" value="4"></div>
              <div class="field"><label>Gap sipër (mm)</label><input id="newDoorTopGap" type="number" min="0" max="30" step="0.5" value="3"></div>
              <div class="field"><label>Gap poshtë (mm)</label><input id="newDoorBottomGap" type="number" min="0" max="30" step="0.5" value="3"></div>
            </div>
            <div class="sectionTag">Lajsnet dekorative (mm)</div>
            <div class="grid2">
              <div class="field"><label>Pozita e llajsneve</label><select id="newFillerPosition"><option value="outside" selected>Jashtë karkasës — shto trashësinë në dimensionin total</option><option value="inside">Brenda karkasës — përshtat hapësirën</option><option value="flush_carcass">Rrafsh me korpusin</option><option value="flush_fronts">Rrafsh me frontet / dyert</option></select></div>
              <div class="field"><label>Majtas</label><input id="newFLeft" type="number" min="1" value="0"></div>
              <div class="field"><label>Djathtas</label><input id="newFRight" type="number" min="1" value="0"></div>
              <div class="field"><label>Sipër — lartësia (mm)</label><input id="newFTop" type="number" min="1" value="0"></div>
              <div class="field"><label>Lajsne majtas — lartësia (mm)</label><input id="newFLeftH" type="number" min="1" value="2400"></div>
              <div class="field"><label>Lajsne majtas — thellësia (mm)</label><input id="newFLeftD" type="number" min="1" value="600"></div>
              <div class="field"><label>Lajsne djathtas — lartësia (mm)</label><input id="newFRightH" type="number" min="1" value="2400"></div>
              <div class="field"><label>Lajsne djathtas — thellësia (mm)</label><input id="newFRightD" type="number" min="1" value="600"></div>
              <div class="field"><label>Lajsne sipër — gjerësia (mm, 0 = AUTO)</label><input id="newFTopW" type="number" min="0" value="0"></div>
              <div class="field"><label>Lajsne sipër — thellësia (mm)</label><input id="newFTopD" type="number" min="1" value="600"></div>
              <div class="field"><label>Futja e lajsnes majtas nga fasada (mm)</label><input id="newFLeftInset" type="number" min="0" max="1200" value="0"></div>
              <div class="field"><label>Futja e lajsnes djathtas nga fasada (mm)</label><input id="newFRightInset" type="number" min="0" max="1200" value="0"></div>
              <div class="field"><label>Futja e lajsnes sipër nga fasada (mm)</label><input id="newFTopInset" type="number" min="0" max="1200" value="0"></div>
            </div>
            <div class="sectionTag">Këmbët dhe coklla — opsionale</div>
            <div class="grid2">
              <div class="field"><label class="toggle"><input id="newPlinth" type="checkbox"> Shto cokllën përpara (mbulon këmbët)</label></div>
              <div class="field"><label>Lartësia e cokllës (mm)</label><input id="newPlinthHeight" type="number" min="40" max="250" value="100"></div>
              <div class="field"><label class="toggle"><input id="newFeet" type="checkbox"> Shto këmbë të rregullueshme</label></div>
              <div class="field"><label>Numri i këmbëve</label><select id="newFootCount"><option value="4" selected>4 këmbë</option><option value="6">6 këmbë</option><option value="8">8 këmbë</option></select></div>
              <div class="field"><label>Lartësia e këmbës (mm)</label><input id="newFootHeight" type="number" min="20" max="250" value="100"></div>
              <div class="field"><label>Diametri i këmbës (mm)</label><input id="newFootDiameter" type="number" min="25" max="100" value="50"></div>
              <div class="field"><label>Futja nga skaji i korpusit (mm)</label><input id="newFootInset" type="number" min="30" max="250" value="70"></div>
            </div>
            <div class="sectionTag">Brendësia — parapërgatitja e CAD-it</div>
            <div class="grid2">
              <div class="field"><label>Raftet për zonë (0–12)</label><input id="newShelves" type="number" min="0" max="12" value="0"></div>
              <div class="field"><label>Zona për sirtarë (0 = pa sirtarë)</label><select id="newDrawerZone"><option value="0">Pa sirtarë</option><option value="1">Zona 1</option><option value="2">Zona 2</option><option value="3">Zona 3</option><option value="4">Zona 4</option><option value="5">Zona 5</option></select></div>
              <div class="field"><label>Numri i sirtarëve (2–7)</label><input id="newDrawerCount" type="number" min="2" max="7" value="4"></div>
              <div class="field"><label>Sistemi i sirtarëve</label><select id="newDrawerMode"><option value="full_box">Kuti / korpus i brendshëm</option><option value="side_panels">Dy panele anësore + fronte</option></select></div>
              <div class="field"><label>Trashësia e paneleve anësore (mm)</label><input id="newDrawerPanelT" type="number" min="8" max="60" value="36"></div>
              <div class="field"><label>Tërheqja nga dyert (mm)</label><input id="newDrawerInset" type="number" min="0" max="250" value="50"></div>
              <div class="field"><label>Varëse / shufër në zonë</label><select id="newRodZone"><option value="0">Pa varëse</option><option value="1">Zona 1</option><option value="2">Zona 2</option><option value="3">Zona 3</option><option value="4">Zona 4</option><option value="5">Zona 5</option></select></div>
              <div class="field"><label>Gap ndërmjet sirtarëve (mm)</label><input id="newDoorGap" type="number" min="0" max="20" step="0.5" value="3"></div>
            </div>
            <div class="note">Zgjidh elementet fillestare këtu, pastaj në CAD selekto zonën dhe edito manualisht raftet, sirtarët, ndarjet e varëset. Dyer rrëshqitëse / kornizë alumini nuk eksportohen pa profil mekanizmi të verifikuar.</div>
            <div class="note">Dimensionet W/H/D janë të trupit të garderobës. Lajsnet shtohen jashtë atyre dimensioneve dhe përfshihen si panele në listën e prodhimit.</div>
          </div>
          <div class="modalFoot"><button class="soft" onclick="closeNewWizard()">Anulo</button><button class="green" onclick="prepareNewWardrobe()">PËRGATIT CAD</button></div>
        </div>
      </div>
      <div id="materialModal" class="modal" onclick="if(event.target===this)closeMaterialEditor()">
        <div class="modalCard">
          <div class="modalHead">MATERIALET E GARDEROBËS — PROFIL PËR KËTË DOLLAP</div>
          <div class="modalBody">
            <div class="note warn"><b>AUTO / PA NDRYSHIM</b> ruan materialin aktual. Materiali KORPUSI përdoret si bazë për panelet që s’kanë material specifik. Zgjedhjet ruhen brenda këtij dollapi dhe përdoren për editimet e ardhshme.</div>
            <div class="matGrid" style="margin-top:10px">
              <div class="matGroup"><b>Korpusi</b><div class="field"><label>KORPUSI — material bazë</label><div style="display:flex;gap:5px;align-items:center"><select id="mat_body" style="flex:1"></select><button class="soft" style="width:auto;padding:7px 9px" onclick="openWardrobeFinder('body')">Finder</button></div></div><div class="field"><label>Anësore majtas</label><div style="display:flex;gap:5px;align-items:center"><select id="mat_side_left" style="flex:1"></select><button class="soft" style="width:auto;padding:7px 9px" onclick="openWardrobeFinder('side_left')">Finder</button></div></div><div class="field"><label>Anësore djathtas</label><div style="display:flex;gap:5px;align-items:center"><select id="mat_side_right" style="flex:1"></select><button class="soft" style="width:auto;padding:7px 9px" onclick="openWardrobeFinder('side_right')">Finder</button></div></div></div>
              <div class="matGroup"><b>Panelet horizontale</b><div class="field"><label>Fundi</label><div style="display:flex;gap:5px;align-items:center"><select id="mat_bottom" style="flex:1"></select><button class="soft" style="width:auto;padding:7px 9px" onclick="openWardrobeFinder('bottom')">Finder</button></div></div><div class="field"><label>Tavani</label><div style="display:flex;gap:5px;align-items:center"><select id="mat_top" style="flex:1"></select><button class="soft" style="width:auto;padding:7px 9px" onclick="openWardrobeFinder('top')">Finder</button></div></div><div class="field"><label>Shpina</label><div style="display:flex;gap:5px;align-items:center"><select id="mat_back" style="flex:1"></select><button class="soft" style="width:auto;padding:7px 9px" onclick="openWardrobeFinder('back')">Finder</button></div></div></div>
              <div class="matGroup"><b>Brendësia</b><div class="field"><label>Raftet</label><div style="display:flex;gap:5px;align-items:center"><select id="mat_shelf" style="flex:1"></select><button class="soft" style="width:auto;padding:7px 9px" onclick="openWardrobeFinder('shelf')">Finder</button></div></div><div class="field"><label>Ndarjet vertikale/horizontale</label><div style="display:flex;gap:5px;align-items:center"><select id="mat_divider" style="flex:1"></select><button class="soft" style="width:auto;padding:7px 9px" onclick="openWardrobeFinder('divider')">Finder</button></div></div><div class="field"><label>Panelet filler / shtesat</label><div style="display:flex;gap:5px;align-items:center"><select id="mat_filler" style="flex:1"></select><button class="soft" style="width:auto;padding:7px 9px" onclick="openWardrobeFinder('filler')">Finder</button></div></div></div>
              <div class="matGroup"><b>Kutia e sirtarit</b><div class="field"><label>Anësoret e kutisë</label><div style="display:flex;gap:5px;align-items:center"><select id="mat_drawer_side" style="flex:1"></select><button class="soft" style="width:auto;padding:7px 9px" onclick="openWardrobeFinder('drawer_side')">Finder</button></div></div><div class="field"><label>Prapa e kutisë</label><div style="display:flex;gap:5px;align-items:center"><select id="mat_drawer_back" style="flex:1"></select><button class="soft" style="width:auto;padding:7px 9px" onclick="openWardrobeFinder('drawer_back')">Finder</button></div></div><div class="field"><label>Fundi i kutisë</label><div style="display:flex;gap:5px;align-items:center"><select id="mat_drawer_bottom" style="flex:1"></select><button class="soft" style="width:auto;padding:7px 9px" onclick="openWardrobeFinder('drawer_bottom')">Finder</button></div></div></div>
              <div class="matGroup"><b>Frontet</b><div class="field"><label>Kapakët / frontet e sirtarëve</label><div style="display:flex;gap:5px;align-items:center"><select id="mat_drawer_front" style="flex:1"></select><button class="soft" style="width:auto;padding:7px 9px" onclick="openWardrobeFinder('drawer_front')">Finder</button></div></div><div class="field"><label>Dyert / frontet e dollapit</label><div style="display:flex;gap:5px;align-items:center"><select id="mat_front" style="flex:1"></select><button class="soft" style="width:auto;padding:7px 9px" onclick="openWardrobeFinder('front')">Finder</button></div></div></div>
              <div class="matGroup"><b>Veprime</b><button class="soft wide" onclick="copyBodyMaterialToPanels()">Kopjo KORPUSIN te panelet</button><div style="height:6px"></div><button class="soft wide" onclick="clearMaterialOverrides()">Pastro override — AUTO</button><div class="note" style="margin-top:7px">Mund të zgjedhësh material nga modeli ose me <b>Finder</b> nga e njëjta bibliotekë/material picker i sistemit kryesor. Cut List / Optimizer / Kantimi marrin materialin real të secilës pjesë.</div></div>
            </div>
          </div>
          <div class="modalFoot"><button class="soft" onclick="closeMaterialEditor()">ANULO</button><button class="green" onclick="saveMaterialProfile()">RUAJ PROFILIN</button><button class="blue" onclick="saveMaterialProfile(true)">RUAJ + APLIKO NË MODEL</button></div>
        </div>
      </div>
      <div id="orbit3DModal" class="quickOverlay" role="dialog" aria-modal="true" onclick="if(event.target===this)close3DView()"><div class="quickDialog" style="width:min(1120px,97vw);height:min(88vh,850px);display:flex;flex-direction:column;overflow:hidden"><div class="quickHead"><b>GARDEROBA PRO — PAMJE 3D INTERAKTIVE</b><button class="soft" onclick="close3DView()">Mbyll ✕</button></div><div style="display:flex;gap:7px;flex-wrap:wrap;padding:10px;background:#f4f7fb;border-bottom:1px solid #d9e1eb"><button class="soft" onclick="reset3DView()">QENDRO / RESET</button><button class="soft" onclick="set3DPreset('front')">Përpara</button><button class="soft" onclick="set3DPreset('left')">Ana e majtë</button><button class="soft" onclick="set3DPreset('right')">Ana e djathtë</button><button class="soft" onclick="set3DPreset('top')">Nga lart</button><button class="soft" onclick="set3DPreset('inside')">Brendësia</button><span class="note" style="align-self:center">Tërhiq mausin = rrotullo • Shift + tërhiq = lëviz • Rrota = zmadho/zvogëlo</span></div><div id="orbit3DStage" style="flex:1;min-height:0;background:linear-gradient(#fafdff,#eaf0f7);touch-action:none;cursor:grab"><svg id="orbit3DSvg" viewBox="0 0 1100 680" preserveAspectRatio="xMidYMid meet" style="width:100%;height:100%;touch-action:none"></svg></div><div class="quickFoot"><span id="orbit3DInfo" class="note" style="margin-right:auto;align-self:center">Modeli paraprak 3D</span><button class="soft" onclick="close3DView()">KTHEHU NË CAD</button><button class="blue" onclick="createNew()">KRIJO NË SKETCHUP</button></div></div></div>
      <div id="quickEditModal" class="quickOverlay" role="dialog" aria-modal="true" aria-labelledby="quickEditTitle" onclick="if(event.target===this)closeQuickEditor()"><div class="quickDialog"><div class="quickHead"><b id="quickEditTitle">Parametrat e elementit</b><button class="soft" onclick="closeQuickEditor()">Mbyll ✕</button></div><div class="quickBody"><div id="quickEditSummary" class="note" style="margin-bottom:12px"></div><div id="quickEditFields" class="quickGrid"></div><div id="dividerSplitOptions" class="accent" style="display:none;margin-top:12px"><b style="color:#075da8">Ndarja e zonës</b><div class="quickGrid" style="margin-top:8px"><div class="quickField"><label for="qe_splitmode">Mënyra e ndarjes</label><select id="qe_splitmode" onchange="toggleDividerSplitFields()"><option value="position">Sipas pozicionit që vendosa</option><option value="equal">Dy zona baraz</option><option value="custom">Dimensione të caktuara</option></select></div><div class="quickField" id="qe_leftWrap"><label for="qe_leftwidth">Zona majtas (mm)</label><input id="qe_leftwidth" type="number" min="80" step="1" oninput="updateDividerSplitWidths()"></div><div class="quickField" id="qe_rightWrap"><label for="qe_rightwidth">Zona djathtas (mm)</label><input id="qe_rightwidth" type="number" min="80" step="1" readonly></div></div><div class="note" style="margin-top:6px">Përdor një ndarëse për të krijuar saktësisht dy zona. Dimensionet e panelit dhe lartësia e vendosur nuk ndryshojnë.</div></div></div><div class="quickFoot"><button class="soft" onclick="closeQuickEditor()">ANULO</button><button class="green" onclick="saveQuickEditor()">RUAJ NË CAD</button><button class="blue" onclick="saveQuickEditor(true)">RUAJ + APLIKO NË MODEL</button></div></div></div>
      <script>
      let BOOT=null,state={elements:[],references:[],zones:[],materialProfile:{}},selectedId=null,activeBay=0,drag=null,seq=1000,zseq=100,zoneClipboard=null;
      const $=id=>document.getElementById(id), num=(v,d=0)=>{v=+v;return Number.isFinite(v)?v:d}, clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
      function uid(){seq++;return 'N'+seq} function zuid(){zseq++;return 'Z'+zseq} function snap(v){let s=Math.max(1,num($('snap').value,32));return Math.round(v/s)*s} function dragSnap(v,ev){return ev&&ev.shiftKey?snap(v):Math.round(v)}
      function setStatus(s){$('status').textContent=s}
      function deep(v){return JSON.parse(JSON.stringify(v))}
      function parseHeights(txt,n){let a=String(txt||'').split(/[;,\s]+/).map(x=>num(x,0)).filter(x=>x>0);return a.length===n?a:[]}
      function fillMaterialSelect(id,selected=''){let el=$(id);if(!el)return;el.innerHTML='<option value="">AUTO — materiali i frontit</option>';let list=(BOOT&&BOOT.materials)||[];list.forEach(n=>{let o=document.createElement('option');o.value=n;o.textContent=n;el.appendChild(o)});if(selected&&!list.includes(selected)){let o=document.createElement('option');o.value=selected;o.textContent=selected;el.appendChild(o)}el.value=selected||''}
      const MAT_KEYS=['body','side_left','side_right','bottom','top','back','shelf','divider','filler','drawer_side','drawer_back','drawer_bottom','drawer_front','front'];
      function fillWardrobeMaterialSelect(key,selected=''){let el=$('mat_'+key);if(!el)return;el.innerHTML='<option value="">AUTO — pa ndryshim</option>';let list=(BOOT&&BOOT.materials)||[];list.forEach(n=>{let o=document.createElement('option');o.value=n;o.textContent=n;el.appendChild(o)});if(selected&&!list.includes(selected)){let o=document.createElement('option');o.value=selected;o.textContent=selected+' (i ruajtur)';el.appendChild(o)}el.value=selected||''}
      function materialProfileSummary(){let p=state.materialProfile||{},used=MAT_KEYS.filter(k=>p[k]);let txt=used.length?used.map(k=>k+': '+p[k]).slice(0,4).join(' · ')+(used.length>4?' · +'+(used.length-4):''):'AUTO / materialet aktuale';if($('materialSummary'))$('materialSummary').textContent='Materialet: '+txt}
      function openMaterialEditor(){let p=state.materialProfile||{};MAT_KEYS.forEach(k=>fillWardrobeMaterialSelect(k,p[k]||''));$('materialModal').classList.add('show')}
      function closeMaterialEditor(){$('materialModal').classList.remove('show')}
      function openWardrobeFinder(key){if(!MAT_KEYS.includes(key))return;setStatus('Po hap Material Finder për '+key+'...');sketchup.wardrobeOpenMaterialFinder(key)}
      function readMaterialProfile(){let p={};MAT_KEYS.forEach(k=>p[k]=($('mat_'+k)&&$('mat_'+k).value)||'');return p}
      function saveMaterialProfile(applyNow=false){state.materialProfile=readMaterialProfile();materialProfileSummary();closeMaterialEditor();if(applyNow){setStatus('Profili u ruajt. Po aplikohet layout-i dhe materialet në model...');applyModel()}else{setStatus('Duke ruajtur profilin e materialeve në këtë dollap...');sketchup.wardrobeSaveMaterials(JSON.stringify({target_pid:BOOT.target_pid,material_profile:deep(state.materialProfile||{})}))}}
      function copyBodyMaterialToPanels(){let v=$('mat_body').value||'';['side_left','side_right','bottom','top','shelf','divider','filler','drawer_side','drawer_back','drawer_bottom'].forEach(k=>{$('mat_'+k).value=v})}
      function clearMaterialOverrides(){MAT_KEYS.forEach(k=>{$('mat_'+k).value=''})}
      let pendingNewWardrobe=null;
      function openNewWizard(){$('newWardrobeModal').classList.add('show')}
      function closeNewWizard(){$('newWardrobeModal').classList.remove('show')}
      function wizardNum(id,min,max){let v=Number($(id).value);if(!Number.isFinite(v)||v<min||(Number.isFinite(max)&&v>max))throw new Error(id+': vlera duhet të jetë së paku '+min+' mm'+(Number.isFinite(max)?' dhe maksimum '+max+' mm':''));return v}
      function prepareNewWardrobe(){
        try{
          let w=wizardNum('newW',400,6000),h=wizardNum('newH',700,4000),d=wizardNum('newD',300,1200),t=wizardNum('newT',8,40);
          let count=Number($('newZones').value),doors=$('newDoors').value;
          if(![1,2,3,4,5].includes(count))throw new Error('Numër zonash i pavlefshëm');
          let left=wizardNum('newFLeft',0,Infinity),right=wizardNum('newFRight',0,Infinity),top=wizardNum('newFTop',0,Infinity);
          let doorCount=Number($('newDoorCount').value),sideGap=wizardNum('newDoorSideGap',0,30),centerGap=wizardNum('newDoorCenterGap',0,30),topGap=wizardNum('newDoorTopGap',0,30),bottomGap=wizardNum('newDoorBottomGap',0,30);
          if(![1,2,3,4,5,6].includes(doorCount))throw new Error('Numri i fronteve duhet të jetë 1–6.');
          if(count>1 && (w-2*t-(count-1)*t)/count<120)throw new Error('Zonat janë shumë të ngushta për këtë gjerësi / trashësi.');
          if(doors==='sliding' && doorCount!==2)throw new Error('Sistemi rrëshqitës i këtij konfigurimi përdor 2 panele. Zgjidh 2 fronte.');
          pendingNewWardrobe={w,h,d,t,doors,doorCount,doorGaps:{side:sideGap,center:centerGap,top:topGap,bottom:bottomGap},feet:!!$('newFeet').checked,footCount:Number($('newFootCount').value||4),footHeight:wizardNum('newFootHeight',20,250),footDiameter:wizardNum('newFootDiameter',25,100),footInset:wizardNum('newFootInset',30,250),plinth:!!$('newPlinth').checked,plinthHeight:wizardNum('newPlinthHeight',40,250),fillers:{left,right,top,position:$('newFillerPosition').value||'outside',left_height: wizardNum('newFLeftH',1,Infinity),left_depth:wizardNum('newFLeftD',1,Infinity),right_height:wizardNum('newFRightH',1,Infinity),right_depth:wizardNum('newFRightD',1,Infinity),top_width:wizardNum('newFTopW',0,Infinity),top_depth:wizardNum('newFTopD',1,Infinity),left_inset:wizardNum('newFLeftInset',0,1200),right_inset:wizardNum('newFRightInset',0,1200),top_inset:wizardNum('newFTopInset',0,1200)}};
          let iw=w-2*t,ih=h-2*t,id=d-8,step=iw/count;
          state={elements:[],references:[],zones:[],env:{left:t,right:w-t,bottom:t,top:h-t,front:0,back:d-8,width:iw,height:ih,depth:id,panel:t},materialProfile:deep(state.materialProfile||{})};
          for(let i=1;i<count;i++)state.elements.push({id:uid(),type:'divider',x:i*step-t/2,z:0,w:t,h:ih,depth:id,t,source:'new_wizard',locked:false});
          let xs=[0,...state.elements.map(e=>e.x),iw];
          for(let i=0;i<count;i++){let l=xs[i]+(i?t:0),r=xs[i+1];state.zones.push({id:zuid(),parent_id:null,x:l,z:0,w:Math.max(10,r-l),h:ih,level:0,name:String(i+1),active:true})}
          $('mw').textContent=w;$('mh').textContent=h;$('md').textContent=d;$('mi').textContent=iw;
          $('target').textContent='PROJEKT I RI — ende jo në SketchUp';$('sourceBadge').textContent='Krijuar nga zero';
          $('manageDoors').checked=false;
          BOOT.target_pid=null;BOOT.width=w;BOOT.height=h;BOOT.depth=d;
          // Populate CAD only. All generated pieces remain editable before SketchUp placement.
          let shelfCount=wizardNum('newShelves',0,12),drawerZone=Number($('newDrawerZone').value),rodZone=Number($('newRodZone').value);
          let drawerCount=wizardNum('newDrawerCount',2,7),panelT=wizardNum('newDrawerPanelT',8,60),inset=wizardNum('newDrawerInset',0,250),gap=wizardNum('newDoorGap',0,30);
          let zoneList=state.zones;
          zoneList.forEach(z=>{
            for(let j=1;j<=shelfCount;j++){
              let sz=z.z+(j*(z.h-t)/(shelfCount+1));
              state.elements.push({id:uid(),type:'shelf',x:z.x,z:Math.round(sz),w:z.w,h:t,depth:id,t,shelf_kind:'movable',source:'new_wizard',zone_id:z.id,locked:false});
            }
          });
          if(drawerZone>0){
            if(drawerZone>count)throw new Error('Zona e sirtarëve është jashtë numrit të zonave.');
            let b=zoneList[drawerZone-1],dh=Math.min(850,b.h*.48),depth=Math.max(250,id-inset);
            let wizardDrawerMode=$('newDrawerMode').value;state.elements.push({id:uid(),type:'drawer',x:b.x,z:b.z,w:b.w,h:dh,depth,t,count:drawerCount,drawer_mode:wizardDrawerMode,drawer_box_depth:depth,drawer_side_h:120,drawer_side_t:16,drawer_back_t:16,drawer_bottom_t:8,drawer_front_material:'',drawer_runner:12.5,drawer_gap:gap,drawer_front_inset:inset,drawer_box_inset:inset,drawer_heights:[],drawer_left_panel_w:0,drawer_right_panel_w:0,drawer_filler_t:18,drawer_panel_t:panelT,drawer_panel_d:Math.min(450,depth),drawer_panel_h:Math.min(600,dh),source:'new_wizard',zone_id:b.id,locked:false});
          }
          if(rodZone>0){
            if(rodZone>count)throw new Error('Zona e varëses është jashtë numrit të zonave.');
            let b=zoneList[rodZone-1];state.elements.push({id:uid(),type:'rod',x:b.x+35,z:Math.round(b.z+Math.min(1650,b.h-100)),w:Math.max(60,b.w-70),h:25,depth:25,t:25,rod_y:280,rod_diameter:25,source:'new_wizard',zone_id:b.id,locked:false});
          }
          selectedId=null;activeBay=0;closeNewWizard();render();showSelected();
          setStatus('CAD i ri u përgatit. Tani shto rafte/sirtarë dhe kliko KRIJO GARDEROBË TË RE NGA KY CAD.');
        }catch(e){alert(e.message);setStatus('GABIM: '+e.message)}
      }
      let placementMode=null,placementPoint=null;
      function applyUiSettings(){let u=(BOOT&&BOOT.ui_settings)||{},r=document.documentElement;let themes={graphite:['#e9eef4','#ffffff','#142033','#d2dae5','#175ea8'],midnight:['#111827','#1f2937','#f3f4f6','#374151','#60a5fa'],ivory:['#f7f3eb','#fffdf8','#30291f','#ded5c7','#9a6b35'],ocean:['#e8f4f8','#ffffff','#123047','#bfd8e4','#087e9b'],forest:['#edf4ee','#ffffff','#173323','#c7d9cb','#27734a']};let t=themes[u.theme]||themes.graphite;r.style.setProperty('--bg',t[0]);r.style.setProperty('--card',t[1]);r.style.setProperty('--ink',t[2]);r.style.setProperty('--line',t[3]);r.style.setProperty('--blue',t[4]);document.body.dataset.language=u.language||'sq';}
      function init(b){pendingNewWardrobe=null;BOOT=b;applyUiSettings();state={elements:deep(b.elements||[]),references:b.references||[],env:b.envelope,zones:deep(b.zones||[]),materialProfile:deep(b.material_profile||{})};fillMaterialSelect('zoneDrawerFrontMaterial','');fillMaterialSelect('eDrawerFrontMaterial','');$('target').textContent=(b.target_name||'')+(b.target_pid?' — PID '+b.target_pid:'');$('mw').textContent=Math.round(b.width||0);$('mh').textContent=Math.round(b.height||0);$('md').textContent=Math.round(b.depth||0);$('mi').textContent=Math.round(state.env.width||0);$('sourceBadge').textContent=b.scan_source==='saved'?'Layout i ruajtur':'Lexuar nga modeli real';$('frontSetback').value=b.defaults.front_setback||20;$('backClearance').value=b.defaults.back_clearance||8;$('sideClearance').value=b.defaults.side_clearance||1;$('snap').value=String(b.defaults.snap||32);$('manageDoors').checked=!!b.managed_doors;let p=$('preset');p.innerHTML='';(b.presets||[]).forEach(x=>{let o=document.createElement('option');o.value=x.id;o.textContent=x.id+' — '+x.name;p.appendChild(o)});selectedId=null;activeBay=0;ensureZones();let svg=$('svg');if(!svg.dataset.placementBound){svg.addEventListener('pointermove',placementMove);svg.addEventListener('click',placementClick);svg.addEventListener('wheel',ev=>{ev.preventDefault();cadZoom=clamp(cadZoom*(ev.deltaY<0?1.12:0.893),0.55,3.2);render();setStatus('Zoom CAD '+Math.round(cadZoom*100)+'% — përdor rrotën e mausit për afrim/largim.');},{passive:false});svg.dataset.placementBound='1'}render();showSelected();materialProfileSummary();}
      function ensureZones(){if(Array.isArray(state.zones)&&state.zones.length){state.zones.forEach((z,i)=>{z.id=z.id||zuid();z.active=z.active!==false;z.level=num(z.level,0);z.name=z.name||String(i+1)});return}let t=num(state.env.panel,18),ds=state.elements.filter(e=>e.type==='divider'&&num(e.z)<=5&&num(e.h)>=state.env.height-10).sort((a,b)=>a.x-b.x),cuts=[0,...ds.map(e=>num(e.x)),state.env.width];state.zones=[];for(let i=0;i<cuts.length-1;i++){let l=cuts[i]+(i?t:0),r=cuts[i+1];state.zones.push({id:zuid(),parent_id:null,x:l,z:0,w:Math.max(50,r-l),h:state.env.height,level:0,name:String(i+1),active:true})}}
      function zonesByParent(pid){return state.zones.filter(z=>z.parent_id===pid)}
      function bays(){ensureZones();return state.zones.filter(z=>z.active!==false).sort((a,b)=>a.x-b.x||b.z-a.z).map((z,i)=>Object.assign({i},z))}
      function zoneById(id){return state.zones.find(z=>z.id===id)}
      function zonePath(z){let a=[z.name||z.id],p=zoneById(z.parent_id),guard=0;while(p&&guard++<10){a.unshift(p.name||p.id);p=zoneById(p.parent_id)}return a.join('.')}
      function bayForPoint(x,z){let bs=bays(),hits=bs.filter(b=>x>=b.x-2&&x<=b.x+b.w+2&&z>=b.z-2&&z<=b.z+b.h+2).sort((a,b)=>a.w*a.h-b.w*b.h);if(hits.length)return hits[0].i;let best=0,dist=Infinity;bs.forEach((b,i)=>{let cx=b.x+b.w/2,cz=b.z+b.h/2,d=(cx-x)*(cx-x)+(cz-z)*(cz-z);if(d<dist){dist=d;best=i}});return best}
      function activeBayObj(){let bs=bays();activeBay=clamp(activeBay,0,Math.max(0,bs.length-1));return bs[activeBay]||{id:'ROOT',x:0,z:0,w:state.env.width,h:state.env.height,i:0,level:0,name:'1'}}
      function parentBounds(b){let p=zoneById(b.parent_id);return p||{x:0,z:0,w:state.env.width,h:state.env.height,id:null}}
      let cadZoom=1;
      function view(){let W=920,H=680,s=Math.min(690/state.env.width,510/state.env.height)*cadZoom,cx=520,cy=345;return {m:cx,s,x:v=>cx+(v-state.env.width/2)*s,y:v=>cy+(state.env.height/2-v)*s,ix:px=>(px-cx)/s+state.env.width/2,iz:py=>(cy-py)/s+state.env.height/2,W,H}}
      function render(){let s=$('svg'),v=view(),html='';html+='<rect class="carcass" x="'+v.x(0)+'" y="'+v.y(state.env.height)+'" width="'+(state.env.width*v.s)+'" height="'+(state.env.height*v.s)+'"/>';let bs=bays();bs.forEach((b,i)=>{html+='<rect class="bay '+(i===activeBay?'active':'')+'" data-bay="'+i+'" x="'+v.x(b.x)+'" y="'+v.y(b.z+b.h)+'" width="'+(b.w*v.s)+'" height="'+(b.h*v.s)+'"/>';html+='<text class="label" x="'+(v.x(b.x)+6)+'" y="'+(v.y(b.z+b.h)+16)+'">Zona '+zonePath(b)+' · W '+Math.round(b.w)+' × H '+Math.round(b.h)+' × D '+Math.round(state.env.depth)+' mm</text>'});
        (state.references||[]).forEach(r=>{if(r.type==='reference'||r.type==='drawer_ref'){let x=v.x(r.x),y=v.y(r.z+r.h),w=Math.max(1,r.w*v.s),h=Math.max(1,r.h*v.s);html+='<rect class="ref" x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'"/>'}});
        state.elements.forEach(e=>{let cls='el '+e.type+(e.id===selectedId?' sel':'');if(['divider','shelf','drawer','door','filler_left','filler_right','filler_top','foot'].includes(e.type)){let x=v.x(e.x),y=v.y(e.z+e.h),w=Math.max(3,e.w*v.s),h=Math.max(3,e.h*v.s);if(e.type==='drawer'){let lp=Math.max(0,num(e.drawer_left_panel_w,0)),rp=Math.max(0,num(e.drawer_right_panel_w,0));if(lp>0)html+='<rect class="drawerFiller" x="'+v.x(e.x)+'" y="'+y+'" width="'+Math.max(2,lp*v.s)+'" height="'+h+'"/>';if(rp>0)html+='<rect class="drawerFiller" x="'+v.x(e.x+e.w-rp)+'" y="'+y+'" width="'+Math.max(2,rp*v.s)+'" height="'+h+'"/>';if(e.drawer_mode==='side_panels'){let pt=clamp(num(e.drawer_panel_t,36),6,60),pd=clamp(num(e.drawer_panel_d,450),100,state.env.depth),ph=clamp(num(e.drawer_panel_h,600),80,state.env.height),pz=clamp(num(e.z,0),0,Math.max(0,state.env.height-ph)),py=v.y(pz+ph),pheight=Math.max(2,ph*v.s);html+='<rect class="drawerFiller" data-drawer-panel="left" data-id="'+e.id+'" x="'+v.x(e.x)+'" y="'+py+'" width="'+Math.max(2,pt*v.s)+'" height="'+pheight+'"/><rect class="drawerFiller" data-drawer-panel="right" data-id="'+e.id+'" x="'+v.x(e.x+e.w-pt)+'" y="'+py+'" width="'+Math.max(2,pt*v.s)+'" height="'+pheight+'"/>';}}html+='<rect class="'+cls+'" data-id="'+e.id+'" x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'"/>';if(e.type==='drawer')html+='<text class="label" x="'+(x+5)+'" y="'+(y+15)+'">'+(e.count||1)+' SIRT. ['+e.id+'] · W '+Math.round(e.w)+' × H '+Math.round(e.h)+' × D '+Math.round(e.depth||state.env.depth)+' mm</text>';else if(e.type==='shelf'||e.type==='divider'||e.type.startsWith('filler_')||e.type==='foot')html+='<text class="label" x="'+(x+5)+'" y="'+Math.max(12,y-4)+'">'+({shelf:'RAFT',divider:'NDARJE',filler_left:'LLAJSNE M',filler_right:'LLAJSNE D',filler_top:'LLAJSNE LART',foot:'KEMBE'}[e.type])+' ['+e.id+'] · '+Math.round(e.w)+' × '+Math.round(e.h)+' × '+Math.round(e.depth||state.env.depth)+' mm</text>'}else if(e.type==='rod'){let x1=v.x(e.x),x2=v.x(e.x+e.w),yy=v.y(e.z);html+='<line class="rod '+(e.id===selectedId?'sel':'')+'" data-id="'+e.id+'" x1="'+x1+'" y1="'+yy+'" x2="'+x2+'" y2="'+yy+'"/>'}});
        // Editable dimension chains for EVERY shelf and vertical divider, placed outside the cabinet outline where possible.
        // Editable layout-style clear-height dimension chains: floor/bottom -> each shelf -> top.
        // Each label is clickable and edits the clear distance, then moves that shelf in Z.
        bs.forEach(b=>{let shelves=state.elements.filter(e=>e.type==='shelf'&&!e.zone_boundary&&((e.zone_id&&e.zone_id===b.id)||(!e.zone_id&&e.x>=b.x-1&&e.x+e.w<=b.x+b.w+1))&&e.z>=b.z-1&&e.z+e.h<=b.z+b.h+1).sort((a,c)=>a.z-c.z);if(!shelves.length)return;let x=Math.max(8,v.x(b.x)-30),prev=b.z; shelves.forEach((e,i)=>{let gap=Math.max(0,e.z-prev),y1=v.y(prev),y2=v.y(e.z),ym=(y1+y2)/2,id=String(e.id||'').replace(/&/g,'&amp;').replace(/\"/g,'&quot;');html+='<line x1="'+x+'" y1="'+y1+'" x2="'+x+'" y2="'+y2+'" stroke="#087b57" stroke-width=1.2/><line x1="'+(x-4)+'" y1="'+y1+'" x2="'+(x+4)+'" y2="'+y1+'" stroke="#087b57"/><line x1="'+(x-4)+'" y1="'+y2+'" x2="'+(x+4)+'" y2="'+y2+'" stroke="#087b57"/><text class="dim dimEdit" data-shelf-gap="'+id+'" data-gap-prev="'+prev+'" x="'+(x-5)+'" y="'+ym+'" transform="rotate(-90 '+(x-5)+' '+ym+')" text-anchor="middle" style="cursor:pointer;fill:#087b57">'+Math.round(gap)+' mm ✎</text>';prev=e.z+e.h;});let topGap=Math.max(0,b.z+b.h-prev),y1=v.y(prev),y2=v.y(b.z+b.h),ym=(y1+y2)/2,topId=String(shelves[shelves.length-1].id||'').replace(/&/g,'&amp;').replace(/\"/g,'&quot;');html+='<line x1="'+x+'" y1="'+y1+'" x2="'+x+'" y2="'+y2+'" stroke="#087b57" stroke-width=1.2/><line x1="'+(x-4)+'" y1="'+y1+'" x2="'+(x+4)+'" y2="'+y1+'" stroke="#087b57"/><line x1="'+(x-4)+'" y1="'+y2+'" x2="'+(x+4)+'" y2="'+y2+'" stroke="#087b57"/><text class="dim dimEdit" data-shelf-topgap="'+topId+'" x="'+(x-5)+'" y="'+ym+'" transform="rotate(-90 '+(x-5)+' '+ym+')" text-anchor="middle" style="cursor:pointer;fill:#087b57">'+Math.round(topGap)+' mm ✎</text>';});
        state.elements.filter(e=>e.type==='shelf'||e.type==='divider').forEach(e=>{let x1=v.x(e.x),x2=v.x(e.x+e.w),yTop=v.y(e.z+e.h),yBottom=v.y(e.z),id=String(e.id||'').replace(/&/g,'&amp;').replace(/"/g,'&quot;');if(e.type==='shelf'){let yy=Math.max(12,yTop-13);html+='<line x1="'+x1+'" y1="'+yy+'" x2="'+x2+'" y2="'+yy+'" stroke="#c07812" stroke-width="1.2"/><line x1="'+x1+'" y1="'+(yy-4)+'" x2="'+x1+'" y2="'+(yy+4)+'" stroke="#c07812"/><line x1="'+x2+'" y1="'+(yy-4)+'" x2="'+x2+'" y2="'+(yy+4)+'" stroke="#c07812"/><text class="dim dimEdit" data-el-dim="'+id+'" x="'+((x1+x2)/2)+'" y="'+(yy-3)+'" text-anchor="middle">RAFT W '+Math.round(e.w)+' mm ✎</text>';}else{let xx=Math.min(910,v.x(e.x+e.w)+16);html+='<line x1="'+xx+'" y1="'+yTop+'" x2="'+xx+'" y2="'+yBottom+'" stroke="#c07812" stroke-width="1.2"/><line x1="'+(xx-4)+'" y1="'+yTop+'" x2="'+(xx+4)+'" y2="'+yTop+'" stroke="#c07812"/><line x1="'+(xx-4)+'" y1="'+yBottom+'" x2="'+(xx+4)+'" y2="'+yBottom+'" stroke="#c07812"/><text class="dim dimEdit" data-divider-dim="'+id+'" transform="translate('+Math.max(10,xx-5)+','+((yTop+yBottom)/2)+') rotate(-90)" text-anchor="middle">H '+Math.round(e.h)+' mm ✎</text><text class="dim dimEdit" data-divider-x="'+id+'" x="'+((x1+x2)/2)+'" y="'+Math.max(14,yTop-9)+'" text-anchor="middle">X '+Math.round(e.x)+' ✎</text>'}});
        if(placementMode&&placementPoint){let b=activeBayObj(),z=clamp(placementPoint.z,b.z,b.z+b.h-state.env.panel),x=b.x,w=b.w,h=state.env.panel;if(placementMode==='divider'){w=Math.max(18,num(state.env.panel,18));h=Math.max(120,Math.min(b.h, 600));z=clamp(placementPoint.z-h/2,b.z,b.z+b.h-h);x=clamp(placementPoint.x-w/2,b.x,b.x+b.w-w)}if(placementMode==='filler_left'||placementMode==='filler_right'){w=Math.max(18,num($('et').value,18));h=b.h;z=b.z;x=placementMode==='filler_left'?b.x-w:b.x+b.w}if(placementMode==='filler_top'){w=b.w;h=Math.max(18,num($('et').value,18));z=b.z+b.h;x=b.x}if(placementMode==='foot'){w=50;h=50;z=Math.max(0,b.z-50);x=clamp(placementPoint.x-25,0,state.env.width-50)}if(placementMode==='rod'){h=6;z=clamp(placementPoint.z,b.z+20,b.z+b.h-20);x=b.x+25;w=Math.max(20,b.w-50)}if(placementMode==='drawer'){h=Math.min(760,b.h*.45);z=clamp(placementPoint.z,b.z,b.z+b.h-h)}html+='<rect class="placePreview" x="'+v.x(x)+'" y="'+v.y(z+h)+'" width="'+Math.max(3,w*v.s)+'" height="'+Math.max(3,h*v.s)+'"/>';}
        html+='<text class="dim" x="'+v.x(0)+'" y="'+(v.y(0)+20)+'">Brendësi '+Math.round(state.env.width)+' × '+Math.round(state.env.height)+' mm</text>';
        // Dimension chains like a furniture technical elevation: each vertical bay width above the cabinet and each horizontal split height at the left.
        let topY=v.y(state.env.height)-18, leftX=v.x(0)-42;
        let totalTopY=v.y(state.env.height)-42; html+='<line x1="'+v.x(0)+'" y1="'+totalTopY+'" x2="'+v.x(state.env.width)+'" y2="'+totalTopY+'" stroke="#075da8" stroke-width="1.3"/><line x1="'+v.x(0)+'" y1="'+(totalTopY-5)+'" x2="'+v.x(0)+'" y2="'+(totalTopY+5)+'" stroke="#075da8"/><line x1="'+v.x(state.env.width)+'" y1="'+(totalTopY-5)+'" x2="'+v.x(state.env.width)+'" y2="'+(totalTopY+5)+'" stroke="#075da8"/><text class="dim dimEdit" data-dim="width" x="'+((v.x(0)+v.x(state.env.width))/2)+'" y="'+(totalTopY-5)+'" text-anchor="middle">'+Math.round(state.env.width)+' mm ✎</text>';
        let rootBays=bs.filter(b=>!b.parent_id).sort((a,b)=>a.x-b.x);
        if(rootBays.length>1){rootBays.forEach(b=>{let x1=v.x(b.x),x2=v.x(b.x+b.w);html+='<line class="dimChain" x1="'+x1+'" y1="'+topY+'" x2="'+x2+'" y2="'+topY+'" stroke="#075da8" stroke-width="1"/><line x1="'+x1+'" y1="'+(topY-4)+'" x2="'+x1+'" y2="'+(topY+4)+'" stroke="#075da8"/><line x1="'+x2+'" y1="'+(topY-4)+'" x2="'+x2+'" y2="'+(topY+4)+'" stroke="#075da8"/><text class="dim" x="'+((x1+x2)/2)+'" y="'+(topY-4)+'" text-anchor="middle">'+Math.round(b.w)+'</text>'})}
        let horizontalBays=bs.filter(b=>!b.parent_id).sort((a,b)=>a.z-b.z);
        if(horizontalBays.length>1){horizontalBays.forEach(b=>{let y1=v.y(b.z+b.h),y2=v.y(b.z);html+='<line x1="'+leftX+'" y1="'+y1+'" x2="'+leftX+'" y2="'+y2+'" stroke="#075da8" stroke-width="1"/><line x1="'+(leftX-4)+'" y1="'+y1+'" x2="'+(leftX+4)+'" y2="'+y1+'" stroke="#075da8"/><line x1="'+(leftX-4)+'" y1="'+y2+'" x2="'+(leftX+4)+'" y2="'+y2+'" stroke="#075da8"/><text class="dim" transform="translate('+(leftX-6)+','+((y1+y2)/2)+') rotate(-90)" text-anchor="middle">'+Math.round(b.h)+'</text>'})}
        html+='<line x1="'+v.x(0)+'" y1="'+(v.y(0)+39)+'" x2="'+v.x(state.env.width)+'" y2="'+(v.y(0)+39)+'" stroke="#075da8" stroke-width="1.2"/><line x1="'+v.x(0)+'" y1="'+(v.y(0)+32)+'" x2="'+v.x(0)+'" y2="'+(v.y(0)+46)+'" stroke="#075da8"/><line x1="'+v.x(state.env.width)+'" y1="'+(v.y(0)+32)+'" x2="'+v.x(state.env.width)+'" y2="'+(v.y(0)+46)+'" stroke="#075da8"/><text class="dim dimEdit" data-dim="width" x="'+(v.x(0)+v.x(state.env.width))/2+'" y="'+(v.y(0)+34)+'" text-anchor="middle">W '+Math.round(state.env.width)+' mm ✎</text>';
        let dx=v.x(0)-22,dy=v.y(state.env.height),dy2=v.y(0);html+='<line x1="'+dx+'" y1="'+dy+'" x2="'+dx+'" y2="'+dy2+'" stroke="#075da8" stroke-width="1.2"/><line x1="'+(dx-6)+'" y1="'+dy+'" x2="'+(dx+6)+'" y2="'+dy+'" stroke="#075da8"/><line x1="'+(dx-6)+'" y1="'+dy2+'" x2="'+(dx+6)+'" y2="'+dy2+'" stroke="#075da8"/><text class="dim dimEdit" data-dim="height" transform="translate('+(dx-8)+','+((dy+dy2)/2)+') rotate(-90)" text-anchor="middle">H '+Math.round(state.env.height)+' mm ✎</text>';
        html+='<text class="dim dimEdit" data-dim="depth" x="'+(v.x(state.env.width)-5)+'" y="'+(v.y(state.env.height)-14)+'" text-anchor="end">D '+Math.round(state.env.depth)+' mm ✎</text>';s.innerHTML=html;bindSvg();metrics();let b=activeBayObj();$('bayBadge').textContent='Zona '+zonePath(b)+' · Niveli '+(num(b.level)+1);$('zoneTitle').textContent='Zona '+zonePath(b)+' — W '+Math.round(b.w)+' × H '+Math.round(b.h)+' × D '+Math.round(state.env.depth)+' mm';$('bayX').value=Math.round(b.x);$('bayZ').value=Math.round(b.z);$('bayW').value=Math.round(b.w);$('bayH').value=Math.round(b.h);renderExterior()}
      function renderExterior(){let s=$('outerSvg');if(!s)return;let W=Math.max(1,num(state.env.width)),H=Math.max(1,num(state.env.height)),m=90,scale=Math.min(720/W,520/H),x0=m,y0=590-H*scale,ww=W*scale,hh=H*scale,t=Math.max(1,num(state.env.panel,18))*scale;let html='<rect x="'+x0+'" y="'+y0+'" width="'+ww+'" height="'+hh+'" fill="#d7c2a2" stroke="#263d56" stroke-width="3"/><rect x="'+(x0+t)+'" y="'+(y0+t)+'" width="'+Math.max(1,ww-2*t)+'" height="'+Math.max(1,hh-2*t)+'" fill="#a7835a" stroke="#263d56" stroke-width="1"/>';let doors=(state.elements||[]).filter(e=>e.type==='door');let mode=pendingNewWardrobe?pendingNewWardrobe.doors:'hinged',count=pendingNewWardrobe?pendingNewWardrobe.doorCount:(doors.length||2);if(mode==='none')count=0;if(mode==='sliding')count=2;if(doors.length){doors.sort((a,b)=>a.x-b.x).forEach(e=>{let x=x0+e.x/W*ww,y=y0+(H-e.z-e.h)/H*hh,w=e.w/W*ww,h=e.h/H*hh;html+='<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="#d6e0e8" stroke="#314e6b" stroke-width="2"/>'})}else if(count>0){let gap=Math.max(0,num(pendingNewWardrobe&&pendingNewWardrobe.doorGaps?pendingNewWardrobe.doorGaps.center:3))*scale,side=Math.max(0,num(pendingNewWardrobe&&pendingNewWardrobe.doorGaps?pendingNewWardrobe.doorGaps.side:3))*scale,doorW=(ww-2*side-(count-1)*gap)/count;for(let i=0;i<count;i++){let x=x0+side+i*(doorW+gap);html+='<rect x="'+x+'" y="'+(y0+side)+'" width="'+doorW+'" height="'+Math.max(1,hh-2*side)+'" fill="'+(mode==='glass'?'#b9dce8':'#d9c3a5')+'" fill-opacity="'+(mode==='glass'?'0.6':'1')+'" stroke="#314e6b" stroke-width="2"/>';if(mode==='glass'){html+='<rect x="'+(x+4)+'" y="'+(y0+side+4)+'" width="'+Math.max(1,doorW-8)+'" height="'+Math.max(1,hh-2*side-8)+'" fill="none" stroke="#536f83" stroke-width="3"/>'}else if(mode!=='sliding'){html+='<line x1="'+(x+doorW-9)+'" y1="'+(y0+hh*.48)+'" x2="'+(x+doorW-9)+'" y2="'+(y0+hh*.54)+'" stroke="#5e6770" stroke-width="3"/>'}}}html+='<line x1="'+x0+'" y1="'+(y0-20)+'" x2="'+(x0+ww)+'" y2="'+(y0-20)+'" stroke="#075da8"/><text x="'+(x0+ww/2)+'" y="'+(y0-27)+'" text-anchor="middle" class="dim">W '+Math.round(W)+' mm</text><line x1="'+(x0-22)+'" y1="'+y0+'" x2="'+(x0-22)+'" y2="'+(y0+hh)+'" stroke="#075da8"/><text transform="translate('+(x0-30)+','+(y0+hh/2)+') rotate(-90)" text-anchor="middle" class="dim">H '+Math.round(H)+' mm</text><text x="'+(x0+ww/2)+'" y="'+(y0+hh+22)+'" text-anchor="middle" class="dim">FASADA • '+(mode==='none'?'PA DYER':mode==='sliding'?'RRËSHQITËSE':mode==='glass'?'XHAM / ALUMIN':'ME BAGLLAMA')+'</text>';s.innerHTML=html}
      let lastElementDragMoved=false;
      function editShelfGap(id,topGap=false){let e=state.elements.find(x=>String(x.id)===String(id));if(!e||e.type!=='shelf')return;let b=zoneById(e.zone_id)||activeBayObj(),shelves=state.elements.filter(x=>x.type==='shelf'&&!x.zone_boundary&&((x.zone_id&&x.zone_id===b.id)||(!x.zone_id&&x.x>=b.x-1&&x.x+x.w<=b.x+b.w+1))&&x.z>=b.z-1&&x.z+x.h<=b.z+b.h+1).sort((a,c)=>a.z-c.z),idx=shelves.findIndex(x=>String(x.id)===String(id));if(idx<0)return;let prev=idx===0?b.z:shelves[idx-1].z+shelves[idx-1].h;let current=topGap?(b.z+b.h-(e.z+e.h)):(e.z-prev);let label=topGap?'Hapësira nga rafti deri në tavanin e zonës (mm):':'Distanca e lirë nga rafti paraprak/fundi deri te ky raft (mm):';let raw=prompt(label,Math.round(current));if(raw===null)return;let gap=Number(String(raw).replace(',','.'));if(!Number.isFinite(gap)||gap<0)return alert('Shkruaj distancë jo-negative në mm.');if(topGap){let targetZ=b.z+b.h-e.h-gap;if(idx>0&&targetZ<shelves[idx-1].z+shelves[idx-1].h)return alert('Distanca e sipërme bie mbi raftin paraprak.');e.z=targetZ}else{let targetZ=prev+gap;if(targetZ+e.h>b.z+b.h)return alert('Distanca e zgjedhur e kalon lartësinë e zonës.');if(idx<shelves.length-1&&targetZ+e.h>shelves[idx+1].z)return alert('Nuk ka hapësirë: rafti do të përplasej me raftin tjetër.');e.z=targetZ}selectedId=e.id;activeBay=bayForPoint(e.x+e.w/2,e.z+e.h/2);render();showSelected();setStatus('Distanca u ndryshua në '+Math.round(gap)+' mm; dimensionet e layout-it u rillogaritën.');}
      function editDividerDimension(id,kind){let e=state.elements.find(x=>String(x.id)===String(id)&&x.type==='divider');if(!e)return;let label=kind==='height'?'Lartësia e ndarjes vertikale (mm):':'Pozicioni X nga ana e majtë e korpusit (mm):';let current=kind==='height'?e.h:e.x;let raw=prompt(label,Math.round(current));if(raw===null)return;let val=Number(String(raw).replace(',','.'));if(!Number.isFinite(val)||val<1)return alert('Shkruaj dimension pozitiv në mm.');if(kind==='height'){let maxH=Math.max(1,state.env.height-e.z);if(val>maxH)return alert('Lartësia e ndarjes nuk mund ta kalojë hapësirën deri në pjesën e sipërme.');e.h=val;}else{let maxX=Math.max(0,state.env.width-e.w);if(val>maxX)return alert('Pozicioni X është jashtë dollapit.');e.x=val;}selectedId=e.id;activeBay=bayForPoint(e.x+e.w/2,e.z+e.h/2);render();showSelected();setStatus(kind==='height'?'Lartësia e ndarjes u ndryshua në '+Math.round(e.h)+' mm. Shtyp APLIKO NË MODEL.':'Pozicioni i ndarjes u ndryshua në X '+Math.round(e.x)+' mm. Shtyp APLIKO NË MODEL.');}
      function bindSvg(){let s=$('svg');s.querySelectorAll('[data-id]').forEach(n=>{n.onpointerdown=ev=>{ev.preventDefault();ev.stopPropagation();lastElementDragMoved=false;select(n.dataset.id);let e=getSel();if(!e||e.locked||e.zone_boundary)return;let p=svgPoint(ev),b=e.zone_id?zoneById(e.zone_id):activeBayObj();drag={id:e.id,sx:p.x,sz:p.z,ox:e.x,oz:e.z,pointerId:ev.pointerId,moved:false,zone_id:b&&b.id};document.body.style.userSelect='none';s.style.cursor=e.type==='shelf'?'ns-resize':'grabbing';setStatus(e.type==='shelf'?'Rafti u kap me maus — lëvize lart/poshtë dhe lësho për ta vendosur.':(e.type==='door'?'Dera u kap me maus — lëvize ku dëshiron në zonë.':'Elementi u kap me maus.'))};n.onclick=ev=>{ev.stopPropagation();if(lastElementDragMoved){lastElementDragMoved=false;return}openQuickEditor(n.dataset.id)}});s.querySelectorAll('[data-dim]').forEach(n=>{n.onclick=ev=>{ev.preventDefault();ev.stopPropagation();editCadDimension(n.dataset.dim)}});s.querySelectorAll('[data-el-dim]').forEach(n=>{n.onclick=ev=>{ev.preventDefault();ev.stopPropagation();select(n.dataset.elDim);openQuickEditor(n.dataset.elDim)}});s.querySelectorAll('[data-shelf-gap]').forEach(n=>{n.onclick=ev=>{ev.preventDefault();ev.stopPropagation();editShelfGap(n.dataset.shelfGap,false)}});s.querySelectorAll('[data-shelf-topgap]').forEach(n=>{n.onclick=ev=>{ev.preventDefault();ev.stopPropagation();editShelfGap(n.dataset.shelfTopgap,true)}});s.querySelectorAll('[data-divider-dim]').forEach(n=>{n.onclick=ev=>{ev.preventDefault();ev.stopPropagation();editDividerDimension(n.dataset.dividerDim,'height')}});s.querySelectorAll('[data-divider-x]').forEach(n=>{n.onclick=ev=>{ev.preventDefault();ev.stopPropagation();editDividerDimension(n.dataset.dividerX,'x')}});s.querySelectorAll('[data-bay]').forEach(n=>{n.onclick=ev=>{if(ev.target.dataset.id)return;activeBay=+n.dataset.bay;selectedId=null;showSelected();render()}})}
      function syncZoneElements(zone,oldX,oldW){if(!zone)return;let nx=zone.x,nw=zone.w,oldR=oldX+oldW,newR=nx+nw;state.elements.forEach(el=>{if(el.zone_id!==zone.id||el.zone_boundary)return;if(el.type==='shelf'){el.x=nx;el.w=nw}else{let rel=oldW>0?(el.x-oldX)/oldW:0;el.x=clamp(nx+rel*nw,nx,Math.max(nx,newR-Math.max(1,el.w)));if(el.w>nw)el.w=nw}})}
      function moveDividerAndZones(e,newX){let oldX=e.x,t=Math.max(1,e.w||state.env.panel||18),delta=newX-oldX;if(Math.abs(delta)<0.01){e.x=newX;return}let tol=Math.max(3,t+2),active=state.zones.filter(z=>z.active!==false),left=active.filter(z=>Math.abs((z.x+z.w)-oldX)<=tol).sort((a,b)=>a.w-b.w)[0],right=active.filter(z=>Math.abs(z.x-(oldX+t))<=tol).sort((a,b)=>a.w-b.w)[0];e.x=newX;if(!left||!right)return;let minW=80,leftOldX=left.x,leftOldW=left.w,rightOldX=right.x,rightOldW=right.w,rightEnd=right.x+right.w,newRightX=newX+t;if(newX-left.x<minW||rightEnd-newRightX<minW){e.x=oldX;return}left.w=newX-left.x;right.x=newRightX;right.w=rightEnd-newRightX;syncZoneElements(left,leftOldX,leftOldW);syncZoneElements(right,rightOldX,rightOldW);state.elements.forEach(el=>{if(el.zone_boundary&&el.parent_zone_id&&(el.parent_zone_id===left.id||el.parent_zone_id===right.id)){let z=zoneById(el.zone_id);if(z){el.x=z.x;el.w=z.w}}});setStatus('Ndarja vertikale u lëviz dhe zonat + raftet/elementet e lidhura u sinkronizuan automatikisht.')}
      function dragMove(ev){if(!drag)return;let e=state.elements.find(x=>x.id===drag.id);if(!e)return;let p=svgPoint(ev),dx=p.x-drag.sx,dz=p.z-drag.sz;drag.moved=drag.moved||Math.abs(dx)>0.5||Math.abs(dz)>0.5;if(e.type==='divider'){moveDividerAndZones(e,clamp(snap(drag.ox+dx),0,state.env.width-e.w))}else if(e.type==='shelf'){let b=zoneById(e.zone_id)||activeBayObj(),minZ=b?b.z:0,maxZ=b?b.z+b.h-e.h:state.env.height-e.h;e.z=clamp(dragSnap(drag.oz+dz,ev),minZ,maxZ);e.x=b?b.x:e.x;e.w=b?b.w:e.w;let fromBottom=Math.round((e.z-(b?b.z:0))*10)/10,fromTop=Math.round(((b?b.z+b.h:state.env.height)-(e.z+e.h))*10)/10;setStatus('Rafti: '+fromBottom+' mm nga fundi i zonës • '+fromTop+' mm nga lart'+(ev.shiftKey?' • SNAP '+$('snap').value+' mm':' • lëvizje e lirë 1 mm'))}else if(e.type==='door'){let b=zoneById(e.zone_id)||activeBayObj();e.x=clamp(dragSnap(drag.ox+dx,ev),b.x,b.x+b.w-e.w);e.z=clamp(dragSnap(drag.oz+dz,ev),b.z,b.z+b.h-e.h);setStatus('Dera: X '+Math.round((e.x-b.x)*10)/10+' mm • Z '+Math.round((e.z-b.z)*10)/10+' mm'+(ev.shiftKey?' • SNAP '+$('snap').value+' mm':' • lëvizje e lirë 1 mm'))}else{e.x=clamp(snap(drag.ox+dx),0,state.env.width-e.w);e.z=clamp(snap(drag.oz+dz),0,state.env.height-e.h)}activeBay=bayForPoint(e.x+e.w/2,e.z+e.h/2);render();showSelected()}
      function dragEnd(){if(!drag)return;let e=state.elements.find(x=>x.id===drag.id),wasShelf=e&&e.type==='shelf',openAfterClick=!drag.moved,editId=drag.id;lastElementDragMoved=!!drag.moved;drag=null;document.body.style.userSelect='';let s=$('svg');if(s)s.style.cursor='';render();showSelected();if(wasShelf&&lastElementDragMoved)setStatus('Rafti u vendos me maus. Dimensionet manuale mbeten aktive; APLIKO e dërgon ndryshimin në model.');if(openAfterClick)setTimeout(()=>openQuickEditor(editId),0)}
      function svgPoint(ev){let s=$('svg'),r=s.getBoundingClientRect(),vb=s.viewBox.baseVal,px=(ev.clientX-r.left)*vb.width/r.width,py=(ev.clientY-r.top)*vb.height/r.height,v=view();return {x:clamp(v.ix(px),0,state.env.width),z:clamp(v.iz(py),0,state.env.height)}}
      function select(id){selectedId=id;let e=getSel();if(e)activeBay=bayForPoint(e.x+e.w/2,e.z+e.h/2);showSelected();render()} function getSel(){return state.elements.find(e=>e.id===selectedId)}
      function showSelected(){let e=getSel();$('noneSel').style.display=e?'none':'block';$('editCard').style.display=e?'block':'none';if(!e)return;$('etype').value=e.type+(e.zone_boundary?' — kufi zone':'');$('ex').value=Math.round(num(e.x)*10)/10;$('ez').value=Math.round(num(e.z)*10)/10;$('ew').value=Math.round(num(e.w)*10)/10;$('eh').value=Math.round(num(e.h)*10)/10;$('ed').value=Math.round(num(e.depth,state.env.depth)*10)/10;$('et').value=Math.round(num(e.t,state.env.panel)*10)/10;$('drawerField').style.display=e.type==='drawer'?'block':'none';$('doorField').style.display=e.type==='door'?'block':'none';$('rodField').style.display=e.type==='rod'?'block':'none';$('shelfKindField').style.display=e.type==='shelf'?'block':'none';$('ecount').value=e.count||4;$('drawerMode').value=e.drawer_mode||'full_box';$('eDrawerBoxDepth').value=Math.round(num(e.drawer_box_depth,e.depth)*10)/10;$('eDrawerSideH').value=Math.round(num(e.drawer_side_h,120)*10)/10;$('eDrawerSideT').value=Math.round(num(e.drawer_side_t,16)*10)/10;$('eDrawerBackT').value=Math.round(num(e.drawer_back_t,16)*10)/10;$('eDrawerBottomT').value=Math.round(num(e.drawer_bottom_t,8)*10)/10;fillMaterialSelect('eDrawerFrontMaterial',e.drawer_front_material||'');$('eDrawerRunner').value=Math.round(num(e.drawer_runner,12.5)*10)/10;$('eDrawerLeftPanel').value=Math.round(num(e.drawer_left_panel_w,0)*10)/10;$('eDrawerRightPanel').value=Math.round(num(e.drawer_right_panel_w,0)*10)/10;$('eDrawerGap').value=Math.round(num(e.drawer_gap,3)*10)/10;$('eDrawerFrontInset').value=Math.round(num(e.drawer_front_inset,25)*10)/10;$('eDrawerBoxInset').value=Math.round(num(e.drawer_box_inset,45)*10)/10;$('eDrawerHeights').value=Array.isArray(e.drawer_heights)?e.drawer_heights.join(','):'';$('eDoorInset').value=Math.round(num(e.door_inset,0)*10)/10;$('eDoorOpening').value=e.door_opening||'left';$('eRodY').value=Math.round(num(e.rod_y,280)*10)/10;$('eRodDia').value=Math.round(num(e.rod_diameter,e.h||25)*10)/10;$('shelfKind').value=e.shelf_kind||'fixed';$('etop').value=Math.round((e.type==='rod'?state.env.height-e.z:state.env.height-e.z-e.h)*10)/10;$('lockBtn').textContent=e.locked?'Çkyç':'Kyç'}
      function quickField(id,label,value,type='number',opts=null){let v=value===undefined||value===null?'':String(value);if(type==='select'){return '<div class="quickField"><label for="qe_'+id+'">'+label+'</label><select id="qe_'+id+'">'+opts.map(o=>'<option value="'+o[0]+'" '+(v===o[0]?'selected':'')+'>'+o[1]+'</option>').join('')+'</select></div>'}return '<div class="quickField"><label for="qe_'+id+'">'+label+'</label><input id="qe_'+id+'" type="'+type+'" value="'+v.replace(/&/g,'&amp;').replace(/"/g,'&quot;')+'"></div>'}
      function openQuickEditor(id){let e=state.elements.find(x=>x.id===id);if(!e||e.zone_boundary)return;selectedId=id;showSelected();let fields=[];fields.push(quickField('x','X nga majtas (mm)',Math.round(e.x*10)/10));fields.push(quickField('z','Z nga fundi (mm)',Math.round(e.z*10)/10));fields.push(quickField('w','Gjerësi (mm)',Math.round(e.w*10)/10));fields.push(quickField('h','Lartësi / trashësi (mm)',Math.round(e.h*10)/10));fields.push(quickField('depth','Thellësi (mm)',Math.round(num(e.depth,state.env.depth)*10)/10));fields.push(quickField('t','Trashësi paneli (mm)',num(e.t,state.env.panel)));let title='Parametrat — '+({drawer:'Sirtarët',shelf:'Rafti',divider:'Ndarja vertikale',rod:'Shufra për rroba',door:'Dera'}[e.type]||'Elementi');$('quickEditTitle').textContent=title;$('quickEditSummary').textContent='Ndryshimet ruhen fillimisht në CAD. Modeli SketchUp ndryshon vetëm kur shtyp APLIKO NË MODEL.';
        if(e.type==='drawer'){fields.push(quickField('count','Numri i sirtarëve (1–12)',e.count||4));fields.push(quickField('mode','Ndërtimi',e.drawer_mode||'full_box','select',[['full_box','Kuti e brendshme + fronte'],['fronts_only','Vetëm fronte'],['side_panels','Fronte + 2 panele anësore']]));fields.push(quickField('boxdepth','Thellësia e kutisë (mm)',num(e.drawer_box_depth,e.depth)));fields.push(quickField('sideh','Lartësia e anës së kutisë (mm)',num(e.drawer_side_h,120)));fields.push(quickField('sidet','Trashësia e anësoreve (mm)',num(e.drawer_side_t,16)));fields.push(quickField('backt','Trashësia e prapës (mm)',num(e.drawer_back_t,16)));fields.push(quickField('bottomt','Trashësia e fundit (mm)',num(e.drawer_bottom_t,8)));fields.push(quickField('runner','Hapësira e shinave / anë (mm)',num(e.drawer_runner,12.5)));fields.push(quickField('leftpanel','Panel shtesë majtas (mm)',num(e.drawer_left_panel_w,0)));fields.push(quickField('rightpanel','Panel shtesë djathtas (mm)',num(e.drawer_right_panel_w,0)));fields.push(quickField('panelt','Trashësia e paneleve anësore të modulit (default 36 mm)',num(e.drawer_panel_t,36)));fields.push(quickField('paneld','Thellësia e paneleve anësore (mm)',num(e.drawer_panel_d,450)));fields.push(quickField('panelh','Lartësia e paneleve anësore (mm)',num(e.drawer_panel_h,600)));fields.push(quickField('gap','Hap mes fronteve (mm)',num(e.drawer_gap,3)));fields.push(quickField('frontinset','Futja e frontit (mm)',num(e.drawer_front_inset,25)));fields.push(quickField('boxinset','Futja e kutisë (mm)',num(e.drawer_box_inset,45)));fields.push(quickField('heights','Lartësitë e fronteve (CSV mm)',Array.isArray(e.drawer_heights)?e.drawer_heights.join(','):'' ,'text'));let matOpts=[['','AUTO — materiali aktual'],...((BOOT&&BOOT.materials)||[]).map(x=>[x,x])];fields.push(quickField('frontmat','Materiali i fronteve',e.drawer_front_material||'','select',matOpts));}
        if(e.type==='shelf')fields.push(quickField('shelftype','Lloji i raftit',e.shelf_kind||'fixed','select',[['fixed','Fiks'],['movable','I lëvizshëm / 32 mm']]));
        if(e.type==='rod'){fields.push(quickField('rody','Distanca nga fronti (mm)',num(e.rod_y,280)));fields.push(quickField('roddia','Diametri i shufrës (mm)',num(e.rod_diameter,e.h||25)));}
        if(e.type==='door'){fields.push(quickField('doorinset','Futja nga fasada (mm)',num(e.door_inset,0)));fields.push(quickField('opening','Hapja',e.door_opening||'left','select',[['left','Majtas'],['right','Djathtas'],['fixed','Fikse']]));}
        $('quickEditFields').innerHTML=fields.join('');let splitBox=$('dividerSplitOptions');if(splitBox){splitBox.style.display=e.type==='divider'?'block':'none';if(e.type==='divider'){let b=zoneById(e.zone_id)||activeBayObj(),t0=Math.max(1,num(e.t,e.w)),left=Math.max(80,num(e.x)-num(b.x)),right=Math.max(80,num(b.x)+num(b.w)-num(e.x)-t0);$('qe_splitmode').value=e.split_mode||'position';$('qe_leftwidth').value=Math.round(left*10)/10;$('qe_rightwidth').value=Math.round(right*10)/10;toggleDividerSplitFields()}}$('quickEditModal').classList.add('show')}
      function toggleDividerSplitFields(){let m=$('qe_splitmode')?$('qe_splitmode').value:'position',l=$('qe_leftWrap'),r=$('qe_rightWrap');if(l)l.style.display=m==='custom'?'block':'none';if(r)r.style.display=m==='custom'?'block':'none';if(m==='custom')updateDividerSplitWidths()}function updateDividerSplitWidths(){let e=getSel(),b=e&&(zoneById(e.zone_id)||activeBayObj()),t=Math.max(1,num(e&&e.t,e&&e.w));if(!b||!$('qe_leftwidth')||!$('qe_rightwidth'))return;let avail=b.w-t,left=clamp(num($('qe_leftwidth').value,avail/2),80,avail-80);$('qe_rightwidth').value=Math.round((avail-left)*10)/10}
      function closeQuickEditor(){$('quickEditModal').classList.remove('show')}
      function qn(id,def){let el=$('qe_'+id);return el?num(el.value,def):def}
      function saveQuickEditor(applyNow=false){let e=getSel();if(!e)return closeQuickEditor();let x=qn('x',e.x),z=qn('z',e.z),w=qn('w',e.w),h=qn('h',e.h),d=qn('depth',e.depth),t=qn('t',e.t);if(e.type==='divider'&&$('qe_splitmode')){let mode=$('qe_splitmode').value,b=zoneById(e.zone_id)||activeBayObj(),panelT=Math.max(1,t);if(mode==='equal'){x=b.x+(b.w-panelT)/2;e.split_mode='equal'}else if(mode==='custom'){let left=qn('leftwidth',0),right=qn('rightwidth',0),avail=b.w-panelT;if(left<80||right<80||Math.abs(left+right-avail)>1.5){alert('Dimensionet majtas + djathtas duhet të jenë '+Math.round(avail*10)/10+' mm gjithsej (pa trashësinë e ndarëses).');return}x=b.x+left;e.split_mode='custom'}else{e.split_mode='position'}}if([x,z,w,h,d,t].some(v=>!Number.isFinite(v))||w<=0||h<=0||d<=0||t<=0){alert('Kontrollo dimensionet: duhet të jenë numra pozitivë.');return}e.x=clamp(x,0,Math.max(0,state.env.width-1));e.z=clamp(z,0,Math.max(0,state.env.height-1));e.w=clamp(w,1,Math.max(1,state.env.width-e.x));e.h=clamp(h,1,Math.max(1,state.env.height-e.z));e.depth=clamp(d,25,state.env.depth);e.t=clamp(t,6,50);
        if(e.type==='drawer'){e.count=clamp(parseInt(qn('count',e.count||4)),1,12);let previousDrawerMode=e.drawer_mode||'full_box',nextDrawerMode=$('qe_mode').value,ptMode=clamp(qn('panelt',e.drawer_panel_t||36),6,60);if(previousDrawerMode!=='side_panels'&&nextDrawerMode==='side_panels'){e.x=Math.min(state.env.width-80,e.x+ptMode);e.w=Math.max(80,e.w-2*ptMode)}else if(previousDrawerMode==='side_panels'&&nextDrawerMode!=='side_panels'){e.x=Math.max(0,e.x-ptMode);e.w=Math.min(state.env.width-e.x,e.w+2*ptMode)}e.drawer_mode=nextDrawerMode;e.drawer_box_depth=clamp(qn('boxdepth',e.depth),120,state.env.depth);e.drawer_side_h=clamp(qn('sideh',120),50,500);e.drawer_side_t=clamp(qn('sidet',16),6,30);e.drawer_back_t=clamp(qn('backt',16),3,30);e.drawer_bottom_t=clamp(qn('bottomt',8),3,25);e.drawer_runner=clamp(qn('runner',12.5),0,50);e.drawer_left_panel_w=clamp(qn('leftpanel',0),0,state.env.width/2);e.drawer_right_panel_w=clamp(qn('rightpanel',0),0,state.env.width/2);e.drawer_panel_t=clamp(qn('panelt',36),6,60);e.drawer_panel_d=clamp(qn('paneld',450),100,state.env.depth);e.drawer_panel_h=clamp(qn('panelh',600),80,Math.max(80,e.h));e.drawer_gap=clamp(qn('gap',3),0,20);e.drawer_front_inset=clamp(qn('frontinset',25),0,Math.max(0,state.env.depth-20));e.drawer_box_inset=clamp(qn('boxinset',45),0,Math.max(0,state.env.depth-120));e.drawer_heights=String($('qe_heights').value||'').split(/[;,\s]+/).map(v=>num(v,0)).filter(v=>v>0);if(e.drawer_heights.length!==e.count)e.drawer_heights=[];e.drawer_front_material=$('qe_frontmat').value||''}
        if(e.type==='shelf')e.shelf_kind=$('qe_shelftype').value;if(e.type==='rod'){e.rod_y=clamp(qn('rody',280),20,Math.max(20,state.env.depth-20));e.rod_diameter=clamp(qn('roddia',25),10,80);e.h=e.rod_diameter;e.t=e.rod_diameter}if(e.type==='door'){e.door_inset=clamp(qn('doorinset',0),0,Math.max(0,state.env.depth-20));e.door_opening=$('qe_opening').value}activeBay=bayForPoint(e.x+e.w/2,e.z+e.h/2);closeQuickEditor();render();showSelected();setStatus('Parametrat u ruajtën në CAD.');if(applyNow)applyModel()}
      // Lightweight, dependency-free 3D wardrobe preview with mouse orbit, pan and zoom.
      let orbit3D={yaw:-0.68,pitch:0.28,zoom:1,panX:0,panY:0,drag:null};
      function open3DView(){ $('orbit3DModal').classList.add('show');render3DView(); }
      function close3DView(){ $('orbit3DModal').classList.remove('show'); }
      function reset3DView(){orbit3D={yaw:-0.68,pitch:0.28,zoom:1,panX:0,panY:0,drag:null};render3DView()}
      function set3DPreset(p){if(p==='front'){orbit3D.yaw=0;orbit3D.pitch=0.02}if(p==='left'){orbit3D.yaw=-1.45;orbit3D.pitch=.12}if(p==='right'){orbit3D.yaw=1.45;orbit3D.pitch=.12}if(p==='top'){orbit3D.yaw=-.7;orbit3D.pitch=1.05}if(p==='inside'){orbit3D.yaw=3.05;orbit3D.pitch=.12}orbit3D.zoom=1;orbit3D.panX=0;orbit3D.panY=0;render3DView()}
      function render3DView(){let svg=$('orbit3DSvg');if(!svg||!state.env)return;let W=Math.max(1,num(state.env.width)),H=Math.max(1,num(state.env.height)),D=Math.max(1,num(state.env.depth)),t=Math.max(8,num(state.env.panel,18));let cx=W/2,cy=D/2,cz=H/2,unit=Math.min(760/Math.max(W,D),470/H),ca=Math.cos(orbit3D.yaw),sa=Math.sin(orbit3D.yaw),cp=Math.cos(orbit3D.pitch),sp=Math.sin(orbit3D.pitch);let shapes=[];
        function project(x,y,z){x-=cx;y-=cy;z-=cz;let rx=x*ca-y*sa,ry=x*sa+y*ca,rz=z;let py=ry*cp-rz*sp,pz=ry*sp+rz*cp;return {x:550+orbit3D.panX+orbit3D.zoom*(rx*unit),y:340+orbit3D.panY+orbit3D.zoom*(py*unit-pz*unit),depth:py+pz*.1}}
        function box3(x,y,z,w,d,h,fill,stroke='#334d68'){if(w<=0||d<=0||h<=0)return;let pts=[[x,y,z],[x+w,y,z],[x+w,y+d,z],[x,y+d,z],[x,y,z+h],[x+w,y,z+h],[x+w,y+d,z+h],[x,y+d,z+h]].map(a=>project(...a));let faces=[[0,1,5,4],[1,2,6,5],[2,3,7,6],[4,5,6,7],[0,1,2,3]];faces.forEach((f,i)=>{let avg=f.reduce((a,k)=>a+pts[k].depth,0)/f.length;shapes.push({depth:avg,html:'<polygon points="'+f.map(k=>pts[k].x.toFixed(1)+','+pts[k].y.toFixed(1)).join(' ')+'" fill="'+(i===0?fill:i===1?shade3D(fill,-14):i===2?shade3D(fill,-25):shade3D(fill,-7))+'" stroke="'+stroke+'" stroke-width="1.4"/>'})})}
        function shade3D(hex,delta){let h=String(hex).replace('#','');if(h.length!==6)return hex;let n=parseInt(h,16),r=Math.max(0,Math.min(255,(n>>16)+delta)),g=Math.max(0,Math.min(255,((n>>8)&255)+delta)),b=Math.max(0,Math.min(255,(n&255)+delta));return '#'+[r,g,b].map(v=>Math.round(v).toString(16).padStart(2,'0')).join('')}
        // Cabinet carcass: left/right sides, bottom/top, back panel.
        box3(0,0,0,t,D,H,'#d5b995');box3(W-t,0,0,t,D,H,'#d5b995');box3(t,0,0,W-2*t,D,t,'#c8a77f');box3(t,0,H-t,W-2*t,D,t,'#c8a77f');box3(t,D-t,t,W-2*t,t,H-2*t,'#e0c9a7');
        (state.elements||[]).forEach(e=>{let x=clamp(num(e.x),0,W),z=clamp(num(e.z),0,H),w=Math.min(num(e.w),W-x),h=Math.min(num(e.h),H-z),dep=Math.min(num(e.depth,D),D);if(e.type==='divider')box3(x,0,z,w,dep,h,'#d2b48c');else if(e.type==='shelf')box3(x,0,z,w,dep,Math.max(8,h),'#b6c5d7');else if(e.type==='drawer'){let py=Math.max(0,D-num(e.drawer_box_depth,dep));box3(x,py,z,w,Math.min(dep,D-py),h,'#bfa17e');let count=clamp(parseInt(e.count||4),1,12),fh=h/count;for(let i=0;i<count;i++)box3(x,Math.max(0,py-4),z+i*fh,w,4,Math.max(4,fh-3),'#d9c2a4');if(e.drawer_mode==='side_panels'){let pt=num(e.drawer_panel_t,36),pd=Math.min(dep,num(e.drawer_panel_d,450)),ph=Math.min(h,num(e.drawer_panel_h,600));box3(Math.max(0,x-pt),0,z,pt,pd,ph,'#c6a77f');box3(Math.min(W-pt,x+w),0,z,pt,pd,ph,'#c6a77f')}}else if(e.type==='rod'){let r=project(x+2,Math.max(0,D-num(e.rod_y,280)),z+h/2),r2=project(x+w-2,Math.max(0,D-num(e.rod_y,280)),z+h/2);shapes.push({depth:(r.depth+r2.depth)/2,html:'<line x1="'+r.x+'" y1="'+r.y+'" x2="'+r2.x+'" y2="'+r2.y+'" stroke="#7e8792" stroke-width="6" stroke-linecap="round"/>'})}else if(e.type==='door'){box3(x,0,z,w,Math.max(12,t*.7),h,'#d7e3ed')}else if(e.type==='filler_left'||e.type==='filler_right'||e.type==='filler_top'){box3(num(e.x),0,num(e.z),num(e.w),Math.min(D,num(e.depth,D)),num(e.h),'#d8b889')}else if(e.type==='foot'){box3(x,Math.max(0,D/2-num(e.depth,50)/2),0,Math.max(18,w),Math.max(18,dep),Math.max(10,h),'#555b63')}});
        if(pendingNewWardrobe&&pendingNewWardrobe.doors!=='none'&&!(state.elements||[]).some(e=>e.type==='door')){let n=pendingNewWardrobe.doors==='sliding'?2:num(pendingNewWardrobe.doorCount,3),gap=num(pendingNewWardrobe.doorGaps&&pendingNewWardrobe.doorGaps.center,4),side=num(pendingNewWardrobe.doorGaps&&pendingNewWardrobe.doorGaps.side,3),dw=(W-2*side-(n-1)*gap)/n;for(let i=0;i<n;i++)box3(side+i*(dw+gap),-Math.max(12,t*.65),side,dw,Math.max(12,t*.65),H-2*side,pendingNewWardrobe.doors==='glass'?'#b8dce7':'#d8c3a6')}
        shapes.sort((a,b)=>b.depth-a.depth);let all=shapes.map(a=>a.html).join('');svg.innerHTML='<rect x="0" y="0" width="1100" height="680" fill="transparent"/>'+all+'<text x="24" y="32" fill="#243d58" font-size="15" font-weight="700">GARDEROBA 3D · '+Math.round(W)+' × '+Math.round(H)+' × '+Math.round(D)+' mm</text><text x="24" y="54" fill="#52657b" font-size="12">Rrotullo me maus • Shift+drag për pozicionim • Rrota për zoom</text>';let info=$('orbit3DInfo');if(info)info.textContent='W '+Math.round(W)+' · H '+Math.round(H)+' · D '+Math.round(D)+' mm | Zoom '+Math.round(orbit3D.zoom*100)+'%';}
      (function bind3DMouse(){document.addEventListener('DOMContentLoaded',()=>{let stage=$('orbit3DStage');if(!stage)return;stage.addEventListener('pointerdown',e=>{orbit3D.drag={x:e.clientX,y:e.clientY,yaw:orbit3D.yaw,pitch:orbit3D.pitch,panX:orbit3D.panX,panY:orbit3D.panY,pan:e.shiftKey||e.button===1};stage.setPointerCapture(e.pointerId);stage.style.cursor='grabbing'});stage.addEventListener('pointermove',e=>{if(!orbit3D.drag)return;let dx=e.clientX-orbit3D.drag.x,dy=e.clientY-orbit3D.drag.y;if(orbit3D.drag.pan){orbit3D.panX=orbit3D.drag.panX+dx;orbit3D.panY=orbit3D.drag.panY+dy}else{orbit3D.yaw=orbit3D.drag.yaw+dx*.009;orbit3D.pitch=clamp(orbit3D.drag.pitch+dy*.008,-1.35,1.35)}render3DView()});let stop=()=>{orbit3D.drag=null;stage.style.cursor='grab'};stage.addEventListener('pointerup',stop);stage.addEventListener('pointercancel',stop);stage.addEventListener('wheel',e=>{e.preventDefault();orbit3D.zoom=clamp(orbit3D.zoom*(e.deltaY<0?1.1:.91),.35,3.5);render3DView()},{passive:false})})})();
      function exportWardrobePdf(){
        const bs=bays();
        const svgNode=$('svg').cloneNode(true);
        svgNode.querySelectorAll('[data-id]').forEach(n=>{n.removeAttribute('data-id');n.classList.remove('sel')});
        svgNode.querySelectorAll('[data-bay]').forEach(n=>{n.removeAttribute('data-bay');n.classList.remove('active')});
        svgNode.querySelectorAll('[data-dim]').forEach(n=>n.removeAttribute('data-dim'));
        svgNode.setAttribute('xmlns','http://www.w3.org/2000/svg');
        svgNode.setAttribute('width','920');
        svgNode.setAttribute('height','680');
        svgNode.setAttribute('viewBox','0 0 920 680');
        svgNode.setAttribute('preserveAspectRatio','xMidYMid meet');
        const svgMarkup=new XMLSerializer().serializeToString(svgNode);const outerNode=$('outerSvg').cloneNode(true);outerNode.setAttribute('xmlns','http://www.w3.org/2000/svg');outerNode.setAttribute('width','920');outerNode.setAttribute('height','680');outerNode.setAttribute('viewBox','0 0 920 680');const outerMarkup=new XMLSerializer().serializeToString(outerNode);
        const rows=bs.map((b,i)=>`<tr><td>${i+1}</td><td>${zonePath(b)}</td><td>${Math.round(b.x)}</td><td>${Math.round(b.z)}</td><td>${Math.round(b.w)}</td><td>${Math.round(b.h)}</td><td>${Math.round(state.env.depth)}</td></tr>`).join('');
        const elems=state.elements.filter(e=>!e.zone_boundary).map(e=>`<tr><td>${String(e.type||'element')}</td><td>${e.zone_id?zonePath(zoneById(e.zone_id)||{id:e.zone_id}):'—'}</td><td>${Math.round(e.x||0)}</td><td>${Math.round(e.z||0)}</td><td>${Math.round(e.w||0)}</td><td>${Math.round(e.h||0)}</td><td>${Math.round(e.depth||state.env.depth||0)}</td></tr>`).join('');
        const doc=`<!doctype html><html><head><meta charset="utf-8"><title>Garderoba PRO - CAD Dimensionet</title><style>body{font:12px Arial,sans-serif;color:#172337;margin:22px}h1{font-size:20px;margin:0 0 5px}p{color:#56657a;margin:4px 0 12px}.tools{margin:12px 0}button{padding:9px 14px;background:#175fa9;color:#fff;border:0;border-radius:5px;font-weight:bold}svg{display:block;width:100%;height:auto;max-height:70vh;border:1px solid #ccd5e0;background:#fff;overflow:visible;color:#172337}svg text{fill:#172337!important;stroke:#fff;stroke-width:2px;paint-order:stroke}svg .carcass{fill:#fff!important;stroke:#172337!important}svg .el{stroke:#253b58!important}svg .divider{fill:#cbd7e5!important}svg .shelf{fill:#aebfd4!important}svg .drawer{fill:#efd9bf!important}svg .dim{fill:#172337!important;stroke:#fff!important}svg .carcass{fill:#f8fafc;stroke:#253b58;stroke-width:2}svg .ref{fill:none;stroke:#b6c0cd;stroke-width:1;stroke-dasharray:4 4}svg .el{stroke:#31506f;stroke-width:1.4}svg .divider{fill:#cbd7e5;stroke:#31506f}svg .shelf{fill:#aebfd4;stroke:#31506f}svg .drawer{fill:#efd9bf;stroke:#99764e}svg .door{fill:#dbe8f4;fill-opacity:.70;stroke:#2f6593}svg .drawerFiller{fill:#d8c4aa;stroke:#8b6a46;stroke-width:1.2}svg .rod{stroke:#7f8792;stroke-width:7;stroke-linecap:round}svg .label{font:12px Arial,sans-serif;font-weight:700;fill:#18324e;stroke:#fff;stroke-width:3px;paint-order:stroke;stroke-linejoin:round}svg .dim{font:12px Arial,sans-serif;fill:#253b58;stroke:#fff;stroke-width:2px;paint-order:stroke}svg .bay{fill:transparent;stroke:none}svg .placePreview{fill:#2c91e8;fill-opacity:.25;stroke:#0872c8;stroke-width:2}table{width:100%;border-collapse:collapse;margin:10px 0 20px}th,td{border:1px solid #b9c4d1;padding:6px;text-align:right}th{background:#eaf0f7}td:nth-child(2),th:nth-child(2),td:first-child,th:first-child{text-align:left}.small{font-size:10px;color:#667}@page{size:A4 landscape;margin:12mm}@media print{.tools{display:none}svg{max-height:125mm;page-break-inside:avoid}h2{page-break-after:avoid}table{page-break-inside:auto}tr{page-break-inside:avoid}}</style></head><body><div class="tools"><button onclick="window.print()">Printo / Ruaj si PDF</button> <span class="small">Në dritaren e printimit zgjidh “Save as PDF” / “Ruaj si PDF”.</span></div><h1>AJ STUDIO PRO — GARDEROBA PRO</h1><p>Dimensionet CAD • W ${Math.round(state.env.width)} mm • H ${Math.round(state.env.height)} mm • D ${Math.round(state.env.depth)} mm • Trashësia panelit ${Math.round(state.env.panel||18)} mm</p><h2>Pamja e jashtme / fasada</h2>${outerMarkup}<h2>Pamja e brendshme CAD</h2>${svgMarkup}<h2>Dimensionet e zonave / ndarjeve</h2><table><thead><tr><th>#</th><th>Zona</th><th>X (mm)</th><th>Z (mm)</th><th>W (mm)</th><th>H (mm)</th><th>D (mm)</th></tr></thead><tbody>${rows}</tbody></table><h2>Elementet CAD</h2><table><thead><tr><th>Lloji</th><th>Zona</th><th>X (mm)</th><th>Z (mm)</th><th>W (mm)</th><th>H (mm)</th><th>D (mm)</th></tr></thead><tbody>${elems||'<tr><td colspan="7">Nuk ka elemente shtesë</td></tr>'}</tbody></table><p class="small">Raport i gjeneruar nga pamja aktuale e Garderoba PRO. Kontrollo dimensionet para prodhimit.</p></body></html>`;
        try{const blob=new Blob([doc],{type:'text/html;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='AJ_Garderoba_PRO_Dimensionet_CAD.html';a.style.display='none';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);setStatus('Raporti HTML u shkarkua pa pop-up. Hape skedarin e shkarkuar dhe kliko Printo / Ruaj si PDF.');}catch(err){const box=document.createElement('textarea');box.value=doc;box.style.cssText='position:fixed;inset:5%;width:90%;height:90%;z-index:99999;background:white;color:#111';document.body.appendChild(box);box.focus();box.select();alert('Shkarkimi u bllokua. Raporti u hap si tekst: kopjoje në skedar .html dhe hape në shfletues.');}
      }
      function editCadDimension(axis){let current=axis==='width'?state.env.width:axis==='height'?state.env.height:state.env.depth;let label=axis==='width'?'gjerësinë e brendshme':axis==='height'?'lartësinë e brendshme':'thellësinë';let raw=prompt('Shkruaj '+label+' të re në mm:',String(Math.round(current)));if(raw===null)return;let value=Number(String(raw).replace(',','.'));if(!Number.isFinite(value)||value<100||value>6000){alert('Dimensioni duhet të jetë numër nga 100 deri 6000 mm.');return}let old=current;if(Math.abs(value-old)<0.01)return;let ratio=value/old;if(axis==='width'){state.elements.forEach(e=>{e.x*=ratio;e.w*=ratio});state.zones.forEach(z=>{z.x*=ratio;z.w*=ratio});state.env.width=value;if(pendingNewWardrobe)pendingNewWardrobe.w=value+2*num(state.env.panel,18);BOOT.width=state.env.width+2*num(state.env.panel,18)}else if(axis==='height'){state.elements.forEach(e=>{e.z*=ratio;e.h*=ratio});state.zones.forEach(z=>{z.z*=ratio;z.h*=ratio});state.env.height=value;if(pendingNewWardrobe)pendingNewWardrobe.h=value+2*num(state.env.panel,18);BOOT.height=state.env.height+2*num(state.env.panel,18)}else{state.env.depth=value;state.elements.forEach(e=>{if(e.type==='shelf'||e.type==='divider')e.depth=Math.min(e.depth,value);else if(e.type==='drawer')e.depth=Math.min(e.depth,value)});if(pendingNewWardrobe)pendingNewWardrobe.d=value+8;BOOT.depth=state.env.depth+8}if(pendingNewWardrobe){pendingNewWardrobe.w=Math.max(400,pendingNewWardrobe.w);pendingNewWardrobe.h=Math.max(700,pendingNewWardrobe.h);pendingNewWardrobe.d=Math.max(300,pendingNewWardrobe.d)}$('mw').textContent=Math.round(BOOT.width||state.env.width);$('mh').textContent=Math.round(BOOT.height||state.env.height);$('md').textContent=Math.round(BOOT.depth||state.env.depth);$('mi').textContent=Math.round(state.env.width);render();showSelected();setStatus('Dimensioni CAD u ndryshuan. Kontrollo elementet dhe shtyp APLIKO NË MODEL.')}
      function updateSelected(){let e=getSel();if(!e)return;if(e.zone_boundary)return setStatus('Ky është kufi i nën-zonës. Ndrysho dimensionet nga paneli ZONA AKTIVE.');e.x=clamp(snap(num($('ex').value)),0,state.env.width-1);e.z=clamp(snap(num($('ez').value)),0,state.env.height-1);e.w=clamp(num($('ew').value,e.w),1,state.env.width-e.x);e.h=clamp(num($('eh').value,e.h),1,state.env.height-e.z);e.depth=clamp(num($('ed').value,e.depth),25,state.env.depth);e.t=clamp(num($('et').value,e.t),6,50);if(e.type==='drawer'){e.count=clamp(parseInt($('ecount').value||4),1,12);e.drawer_mode=$('drawerMode').value||'full_box';e.drawer_box_depth=clamp(num($('eDrawerBoxDepth').value,e.depth),120,state.env.depth);e.drawer_side_h=clamp(num($('eDrawerSideH').value,120),50,500);e.drawer_side_t=clamp(num($('eDrawerSideT').value,16),6,30);e.drawer_back_t=clamp(num($('eDrawerBackT').value,16),3,30);e.drawer_bottom_t=clamp(num($('eDrawerBottomT').value,8),3,25);e.drawer_front_material=$('eDrawerFrontMaterial').value||'';e.drawer_runner=clamp(num($('eDrawerRunner').value,12.5),0,50);let oldLP=num(e.drawer_left_panel_w,0),oldRP=num(e.drawer_right_panel_w,0),newLP=clamp(num($('eDrawerLeftPanel').value,0),0,state.env.width/2),newRP=clamp(num($('eDrawerRightPanel').value,0),0,state.env.width/2);e.drawer_left_panel_w=newLP;e.drawer_right_panel_w=newRP;e.drawer_gap=clamp(num($('eDrawerGap').value,3),0,20);e.drawer_front_inset=clamp(num($('eDrawerFrontInset').value,25),0,state.env.depth-20);e.drawer_box_inset=clamp(num($('eDrawerBoxInset').value,45),0,state.env.depth-120);e.drawer_heights=parseHeights($('eDrawerHeights').value,e.count)}if(e.type==='door'){e.door_inset=clamp(num($('eDoorInset').value,0),0,state.env.depth-20);e.door_opening=$('eDoorOpening').value||'left'}if(e.type==='rod'){e.rod_y=clamp(num($('eRodY').value,280),20,state.env.depth-20);e.rod_diameter=clamp(num($('eRodDia').value,25),10,80);e.h=e.rod_diameter;e.t=e.rod_diameter}if(e.type==='shelf')e.shelf_kind=$('shelfKind').value;activeBay=bayForPoint(e.x+e.w/2,e.z+e.h/2);render();showSelected();setStatus('Ndryshimi është në CAD. Shtyp APLIKO për ta dërguar në SketchUp.')}
      function setSelectedFromTop(){let e=getSel();if(!e||e.zone_boundary)return;let b=activeBayObj(),top=clamp(num($('etop').value,0),0,b.h-1);e.z=e.type==='rod'?clamp(snap(b.z+b.h-top),b.z,b.z+b.h):clamp(snap(b.z+b.h-top-e.h),b.z,b.z+b.h-e.h);render();showSelected();setStatus('Pozicioni u caktua nga lart e zonës aktive.');}
      function descendants(id){let out=[],q=[id];while(q.length){let p=q.shift();state.zones.filter(z=>z.parent_id===p).forEach(z=>{out.push(z);q.push(z.id)})}return out}
      function rebuildBoundaryForParent(pid){let p=zoneById(pid);if(!p)return;state.elements=state.elements.filter(e=>!(e.zone_boundary&&e.parent_zone_id===pid));let cs=zonesByParent(pid);if(cs.length<2)return;let t=num(state.env.panel,18);if(p.split_axis==='h'){cs.sort((a,b)=>a.z-b.z);for(let i=0;i<cs.length-1;i++){let z=cs[i].z+cs[i].h;state.elements.push({id:uid(),type:'shelf',x:p.x,z:z,w:p.w,h:t,depth:state.env.depth,t:t,shelf_kind:'fixed',source:'zone_boundary',zone_boundary:true,parent_zone_id:pid,locked:true})}}else{cs.sort((a,b)=>a.x-b.x);for(let i=0;i<cs.length-1;i++){let x=cs[i].x+cs[i].w;state.elements.push({id:uid(),type:'divider',x:x,z:p.z,w:t,h:p.h,depth:state.env.depth,t:t,source:'zone_boundary',zone_boundary:true,parent_zone_id:pid,locked:true})}}}
      function updateBayDimensions(){let b=activeBayObj(),pb=parentBounds(b),old=deep(b),minW=clamp(num($('minBayW').value,220),80,pb.w),minH=clamp(num($('minBayH').value,180),80,pb.h),x=clamp(num($('bayX').value,b.x),pb.x,pb.x+pb.w-minW),z=clamp(num($('bayZ').value,b.z),pb.z,pb.z+pb.h-minH),w=clamp(num($('bayW').value,b.w),minW,pb.x+pb.w-x),h=clamp(num($('bayH').value,b.h),minH,pb.z+pb.h-z),affected=state.elements.filter(e=>!e.zone_boundary&&!e.locked&&(e.zone_id===b.id||inBay(e,old)));b.x=snap(x);b.z=snap(z);b.w=Math.max(minW,w);b.h=Math.max(minH,h);affected.forEach(e=>{let rx=(e.x-old.x)/Math.max(old.w,1),rz=(e.z-old.z)/Math.max(old.h,1);e.x=b.x+rx*b.w;e.z=b.z+rz*b.h;if((e.type==='shelf'||e.type==='drawer')&&Math.abs(e.x-old.x)<5){e.x=b.x;e.w=b.w}e.x=clamp(e.x,b.x,b.x+b.w-Math.min(e.w,b.w));e.z=clamp(e.z,b.z,b.z+b.h-Math.min(e.h,b.h));e.zone_id=b.id});if(b.parent_id)rebuildBoundaryForParent(b.parent_id);render();setStatus('Nën-zona u ridimensionua manualisht dhe elementet e saj e ndoqën.');}
      function centerActiveBay(){let b=activeBayObj(),p=parentBounds(b);b.x=snap(p.x+(p.w-b.w)/2);b.z=snap(p.z+(p.h-b.h)/2);if(b.parent_id)rebuildBoundaryForParent(b.parent_id);render();}
      function splitBayAtDivider(b,dividerX,t,dividerId){
        if(!b)return false;
        if(zonesByParent(b.id).some(z=>z.active!==false)){setStatus('Kjo zonë tashmë është e ndarë. Zgjidh njërën nga nën-zonat për të shtuar një ndarje tjetër.');return false}
        const el=(state.elements||[]).find(e=>e.id===dividerId);if(!el)return false;
        // A partial-height panel is only a placed panel, not a full zone boundary.
        if(num(el.z,b.z)>b.z+2||num(el.h,0)<b.h-2){setStatus('Ndarja ruhet me dimensionet e saj, por zonat ndahen vetëm kur paneli shtrihet nga fundi deri në majë të zonës.');return false}
        const cut=clamp(dividerX,b.x+80,b.x+b.w-t-80),leftW=cut-b.x,rightX=cut+t,rightW=b.x+b.w-rightX;
        if(leftW<80||rightW<80){setStatus('Ndarja duhet të lërë së paku 80 mm në secilën zonë.');return false}
        const old=deep(b);b.active=false;b.split_axis='v';
        const left={id:zuid(),parent_id:old.id,x:old.x,z:old.z,w:leftW,h:old.h,level:num(old.level)+1,name:'1',active:true};
        const right={id:zuid(),parent_id:old.id,x:rightX,z:old.z,w:rightW,h:old.h,level:num(old.level)+1,name:'2',active:true};
        state.zones.push(left,right);
        // Keep the divider's exact X/Z/W/H/depth as drawn; only assign ownership of existing items.
        (state.elements||[]).filter(e=>e.id!==dividerId&&!e.zone_boundary&&e.zone_id===old.id).forEach(e=>{e.zone_id=(e.x+e.w/2<cut)?left.id:right.id});
        el.zone_id=left.id;el.zone_boundary=false;el.locked=false;
        const bs=bays();activeBay=Math.max(0,bs.findIndex(z=>z.id===left.id));
        setStatus('Zona u nda në 2 pjesë. Ndarësja ruan dimensionet dhe pozicionin që ke caktuar.');return true;
      }
      function splitBayAtShelf(b,shelfId){
        if(!b)return false;
        if(zonesByParent(b.id).some(z=>z.active!==false)){setStatus('Kjo zonë tashmë është e ndarë. Zgjidh nën-zonën ku dëshiron të shtosh raftin.');return false}
        const sh=(state.elements||[]).find(e=>e.id===shelfId);if(!sh)return false;
        // Only a shelf spanning the full zone width creates a horizontal zone boundary.
        if(num(sh.x,b.x)>b.x+2||num(sh.w,0)<b.w-2){setStatus('Rafti ruhet me dimensionet e veta; zona ndahet vetëm kur rafti kalon gjithë gjerësinë e zonës.');return false}
        const t=Math.max(1,num(sh.h,sh.t||state.env.panel)),cut=clamp(num(sh.z,0),b.z+60,b.z+b.h-t-60),lowH=cut-b.z,upperZ=cut+t,upperH=b.z+b.h-upperZ;
        if(lowH<60||upperH<60){setStatus('Rafti duhet të lërë së paku 60 mm hapësirë sipër dhe poshtë që të krijohen dy zona.');return false}
        const old=deep(b);b.active=false;b.split_axis='h';
        const lower={id:zuid(),parent_id:old.id,x:old.x,z:old.z,w:old.w,h:lowH,level:num(old.level)+1,name:'1',active:true};
        const upper={id:zuid(),parent_id:old.id,x:old.x,z:upperZ,w:old.w,h:upperH,level:num(old.level)+1,name:'2',active:true};
        state.zones.push(lower,upper);
        // The shelf remains at its authored size/position; do not replace it with a full-width boundary.
        (state.elements||[]).filter(e=>e.id!==shelfId&&!e.zone_boundary&&e.zone_id===old.id).forEach(e=>{e.zone_id=(e.z+e.h/2<cut)?lower.id:upper.id});
        sh.zone_id=lower.id;sh.zone_boundary=false;sh.locked=false;
        const bs=bays();activeBay=Math.max(0,bs.findIndex(z=>z.id===lower.id));
        setStatus('Rafti ruan dimensionet e vendosura dhe zona u nda në pjesën e poshtme dhe të sipërme.');return true;
      }
      function splitActiveBay(){let b=activeBayObj(),n=clamp(parseInt($('zoneSplitCount').value||2),2,10),axis=$('zoneSplitAxis').value,t=num(state.env.panel,18),minW=clamp(num($('minBayW').value,220),80,1000),minH=clamp(num($('minBayH').value,180),80,1000),mode=$('zoneSplitMode')?$('zoneSplitMode').value:'equal',avail=(axis==='v'?b.w:b.h)-(n-1)*t,sizes=[];if(avail<=0)return setStatus('Nuk ka hapësirë të mjaftueshme për ndarje.');if(mode==='custom'){sizes=String($('zoneSplitSizes').value||'').split(/[;,\s]+/).map(x=>num(x,-1)).filter(x=>x>0);if(sizes.length!==n)return setStatus('Për dimensione fikse shkruaj saktë '+n+' vlera CSV. Hapësira neto është '+Math.round(avail*10)/10+' mm.');let sum=sizes.reduce((a,c)=>a+c,0);if(Math.abs(sum-avail)>1.5)return setStatus('Shuma e dimensioneve duhet të jetë '+Math.round(avail*10)/10+' mm (pa '+(n-1)+' ndarjet × '+Math.round(t*10)/10+' mm). Tani është '+Math.round(sum*10)/10+' mm.');}else{sizes=Array(n).fill(avail/n)}if(axis==='v'&&sizes.some(x=>x<minW))return setStatus('Një nga nën-zonat është më e ngushtë se minimumi '+minW+' mm.');if(axis==='h'&&sizes.some(x=>x<minH))return setStatus('Një nga nën-zonat është më e ulët se minimumi '+minH+' mm.');b.active=false;b.split_axis=axis;let children=[];if(axis==='v'){let x=b.x;for(let i=0;i<n;i++){let c={id:zuid(),parent_id:b.id,x,z:b.z,w:sizes[i],h:b.h,level:num(b.level)+1,name:String(i+1),active:true};state.zones.push(c);children.push(c);x+=sizes[i]+t}}else{let z=b.z;for(let i=0;i<n;i++){let c={id:zuid(),parent_id:b.id,x:b.x,z,w:b.w,h:sizes[i],level:num(b.level)+1,name:String(i+1),active:true};state.zones.push(c);children.push(c);z+=sizes[i]+t}}rebuildBoundaryForParent(b.id);let bs=bays(),first=children[0];activeBay=Math.max(0,bs.findIndex(x=>x.id===first.id));render();setStatus('Zona '+zonePath(b)+' u nda në '+n+' nën-zona '+(axis==='v'?'vertikale':'horizontale')+(mode==='custom'?' me dimensione fikse.':'.'));}
      function mergeParentZones(){let b=activeBayObj(),p=zoneById(b.parent_id);if(!p)return setStatus('Kjo është zonë bazë; nuk ka prind për bashkim.');let keep=$('zoneMergeKeepContents')?$('zoneMergeKeepContents').checked:true,doomed=descendants(p.id).map(z=>z.id),doom=new Set(doomed),boundaryParents=new Set([p.id,...doomed]);state.elements=state.elements.filter(e=>{if(e.zone_boundary&&boundaryParents.has(e.parent_zone_id))return false;if(doom.has(e.zone_id)){if(keep&&!e.zone_boundary){e.zone_id=p.id;e.parent_zone_id=null;return true}return false}return true});state.zones=state.zones.filter(z=>!doom.has(z.id));p.active=true;p.split_axis=null;selectedId=null;let bs=bays();activeBay=Math.max(0,bs.findIndex(x=>x.id===p.id));render();showSelected();setStatus('Nën-zonat u bashkuan në 1 zonë '+zonePath(p)+(keep?' pa humbur elementet.':' dhe përmbajtja e nën-zonave u pastrua.'));}
      function mergeZoneWithSibling(dir){let b=activeBayObj(),pid=b.parent_id;if(!pid)return setStatus('Bashkimi anësor bëhet vetëm brenda një zone prind.');if(descendants(b.id).some(z=>z.active!==false))return setStatus('Zona aktive ka nën-zona. Bashkoji fillimisht te zona prind.');let p=zoneById(pid),cs=zonesByParent(pid).filter(z=>z.active!==false).sort(p&&p.split_axis==='h'?(a,c)=>a.z-c.z:(a,c)=>a.x-c.x),i=cs.findIndex(z=>z.id===b.id),j=i+(dir<0?-1:1);if(i<0||j<0||j>=cs.length)return setStatus('Nuk ka zonë motër në atë drejtim.');let o=cs[j];if(descendants(o.id).some(z=>z.active!==false))return setStatus('Zona tjetër ka nën-zona. Bashkoji fillimisht.');let merged={id:zuid(),parent_id:pid,x:Math.min(b.x,o.x),z:Math.min(b.z,o.z),w:Math.max(b.x+b.w,o.x+o.w)-Math.min(b.x,o.x),h:Math.max(b.z+b.h,o.z+o.h)-Math.min(b.z,o.z),level:num(b.level),name:[b.name,o.name].sort().join('+'),active:true},ids=new Set([b.id,o.id]);state.elements.forEach(e=>{if(ids.has(e.zone_id)&&!e.zone_boundary)e.zone_id=merged.id});state.zones=state.zones.filter(z=>!ids.has(z.id));state.zones.push(merged);rebuildBoundaryForParent(pid);let bs=bays();activeBay=Math.max(0,bs.findIndex(x=>x.id===merged.id));selectedId=null;render();showSelected();setStatus('Dy zonat u bashkuan në një zonë '+Math.round(merged.w)+' × '+Math.round(merged.h)+' mm; përmbajtja u ruajt.');}
      function inBay(e,b){let cx=e.x+Math.max(1,e.w)/2,cz=e.z+Math.max(1,e.h)/2;return cx>=b.x-2&&cx<=b.x+b.w+2&&cz>=b.z-2&&cz<=b.z+b.h+2}
      function removeZoneType(type,silent=false){let b=activeBayObj(),before=state.elements.length;state.elements=state.elements.filter(e=>e.type!==type||e.zone_boundary||!(e.zone_id===b.id||inBay(e,b))||e.locked);if(!silent){render();showSelected();setStatus((before-state.elements.length)+' elemente '+type+' u hoqën nga zona '+zonePath(b)+'.')}}
      function zonesFromShelves(b,arr){if(!arr.length)return;b.active=false;b.split_axis='h';let t=num(state.env.panel,18),sorted=arr.slice().sort((a,c)=>a.z-c.z),cursor=b.z,idx=1;sorted.forEach(sh=>{let h=sh.z-cursor;if(h>=60)state.zones.push({id:zuid(),parent_id:b.id,x:b.x,z:cursor,w:b.w,h,level:num(b.level)+1,name:String(idx++),active:true});sh.zone_boundary=true;sh.parent_zone_id=b.id;sh.locked=true;cursor=sh.z+sh.h});let last=b.z+b.h-cursor;if(last>=60)state.zones.push({id:zuid(),parent_id:b.id,x:b.x,z:cursor,w:b.w,h:last,level:num(b.level)+1,name:String(idx++),active:true});}
      function applyZoneShelves(){let b=activeBayObj(),n=clamp(parseInt($('zoneShelfCount').value||0),0,24),t=clamp(num($('zoneShelfT').value,state.env.panel),6,50),top=clamp(num($('zoneShelfTop').value,250),0,b.h),bottom=clamp(num($('zoneShelfBottom').value,220),0,b.h),pitch=Math.max(32,num($('zoneShelfPitch').value,320)),mode=$('zoneShelfMode').value,kind=$('zoneShelfKind').value,dep=num($('zoneShelfD').value,0);dep=dep>0?clamp(dep,80,state.env.depth):state.env.depth;removeZoneType('shelf',true);let made=[];if(n>0){let zTop=clamp(b.z+b.h-top-t,b.z,b.z+b.h-t),zBottom=clamp(b.z+bottom,b.z,zTop);for(let i=0;i<n;i++){let z=mode==='pitch'?zTop-i*pitch:(n===1?zTop:zTop-i*(zTop-zBottom)/(n-1));if(z<b.z)break;let e={id:uid(),type:'shelf',x:b.x,z:snap(z),w:b.w,h:t,depth:dep,t:t,shelf_kind:kind,source:'zone_shelves',zone_id:b.id,locked:false};state.elements.push(e);made.push(e)}}if($('zoneShelfMakeZones').checked&&made.length)zonesFromShelves(b,made);activeBay=0;render();setStatus(n+' rafte u aplikuan vetëm në zonën '+zonePath(b)+($('zoneShelfMakeZones').checked?' dhe hapësirat u kthyen në nën-zona.':'.'));}
      function applyZoneDrawers(){let b=activeBayObj(),n=clamp(parseInt($('zoneDrawerCount').value||4),1,12),bottom=clamp(num($('zoneDrawerBottom').value,0),0,b.h-60),h=clamp(num($('zoneDrawerH').value,720),80,b.h-bottom),mode=$('zoneDrawerMode').value,left=clamp(num($('zoneDrawerLeft').value,0),0,b.w/2-20),right=clamp(num($('zoneDrawerRight').value,0),0,b.w/2-20),w=Math.max(80,b.w-left-right),dep=num($('zoneDrawerDepth').value,0);dep=dep>0?clamp(dep,120,state.env.depth):Math.max(250,state.env.depth-45);let sideH=clamp(num($('zoneDrawerSideH').value,120),50,500),sideT=clamp(num($('zoneDrawerSideT').value,16),6,30),backT=clamp(num($('zoneDrawerBackT').value,16),3,30),bottomT=clamp(num($('zoneDrawerBottomT').value,8),3,25),frontMaterial=$('zoneDrawerFrontMaterial').value||'',runner=clamp(num($('zoneDrawerRunner').value,12.5),0,50),gap=clamp(num($('zoneDrawerGap').value,3),0,20),frontInset=clamp(num($('zoneDrawerFrontInset').value,25),0,state.env.depth-20),boxInset=clamp(num($('zoneDrawerBoxInset').value,45),0,state.env.depth-120),heights=parseHeights($('zoneDrawerHeights').value,n),exactZ=Math.round((b.z+bottom)*10)/10;removeZoneType('drawer',true);state.elements.push({id:uid(),type:'drawer',x:b.x+left+(mode==='side_panels'?clamp(num($('zoneDrawerPanelT').value,36),6,60):0),z:exactZ,w:Math.max(80,w-(mode==='side_panels'?2*clamp(num($('zoneDrawerPanelT').value,36),6,60):0)),h,depth:dep,t:18,count:n,drawer_mode:mode,drawer_box_depth:dep,drawer_side_h:sideH,drawer_side_t:sideT,drawer_back_t:backT,drawer_bottom_t:bottomT,drawer_front_material:frontMaterial,drawer_runner:runner,drawer_gap:gap,drawer_front_inset:frontInset,drawer_box_inset:boxInset,drawer_heights:heights,drawer_left_panel_w:left,drawer_right_panel_w:right,drawer_filler_t:18,drawer_panel_t:num($('zoneDrawerPanelT').value,36),drawer_panel_d:num($('zoneDrawerPanelD').value,450),drawer_panel_h:num($('zoneDrawerPanelH').value,600),source:'zone_drawers',zone_id:b.id,locked:false});render();setStatus(n+' sirtarë u krijuan: kuti '+sideT+' mm anësore / '+backT+' mm prapa / '+bottomT+' mm fund; material fronti '+(frontMaterial||'AUTO')+'.');}
      function importDoorsFromRefs(){let fronts=(state.references||[]).filter(r=>r.role==='Front');if(!fronts.length)return setStatus('Nuk u gjetën fronte ekzistuese të identifikuara.');state.elements=state.elements.filter(e=>e.type!=='door');fronts.forEach((r,i)=>state.elements.push({id:uid(),type:'door',x:clamp(r.x,0,state.env.width-1),z:clamp(r.z,0,state.env.height-1),w:clamp(r.w,20,state.env.width),h:clamp(r.h,20,state.env.height),depth:18,t:18,door_inset:0,door_opening:i%2===0?'left':'right',source:'imported_front',zone_id:(bays()[bayForPoint(r.x+r.w/2,r.z+r.h/2)]||activeBayObj()).id,locked:false}));$('manageDoors').checked=true;render();setStatus(fronts.length+' dyer ekzistuese u ngarkuan si dyer CAD. APLIKO do t’i zëvendësojë vetëm nëse opsioni Menaxho/ZËVENDËSO është aktiv.');}
      function addDoor(){let b=activeBayObj(),gap=clamp(num($('doorGap').value,2),0,20),w=Math.max(80,b.w-2*gap),e={id:uid(),type:'door',x:b.x+gap,z:b.z+gap,w,h:Math.max(80,b.h-2*gap),depth:18,t:18,door_inset:0,door_opening:'left',source:'new_door',zone_id:b.id,locked:false};state.elements.push(e);select(e.id);setStatus('Dera u shtua. Kape me maus dhe vendose ku dëshiron.');}
      function addDoorsInBay(){let b=activeBayObj(),n=clamp(parseInt($('doorCount').value||2),1,12),gap=clamp(num($('doorGap').value,2),0,20),usable=Math.max(80,b.w-gap*(n+1)),w=usable/n;for(let i=0;i<n;i++){state.elements.push({id:uid(),type:'door',x:b.x+gap+i*(w+gap),z:b.z+gap,w,h:Math.max(80,b.h-2*gap),depth:18,t:18,door_inset:0,door_opening:i%2===0?'left':'right',source:'zone_doors_quick',zone_id:b.id,locked:false})}$('manageDoors').checked=true;render();setStatus(n+' dyer u krijuan në zonën aktive. Mund t’i lëvizësh një nga një me maus.');}
      function applyZoneDoors(){let b=activeBayObj(),n=clamp(parseInt($('zoneDoorCount').value||2),1,12),gap=clamp(num($('zoneDoorGap').value,2),0,20),top=clamp(num($('zoneDoorTop').value,0),0,b.h-40),bottom=clamp(num($('zoneDoorBottom').value,0),0,b.h-top-40),t=clamp(num($('zoneDoorT').value,18),8,40),inset=clamp(num($('zoneDoorInset').value,0),0,state.env.depth-20),hh=Math.max(40,b.h-top-bottom),usable=Math.max(80,b.w-gap*(n+1)),ww=usable/n;removeZoneType('door',true);for(let i=0;i<n;i++)state.elements.push({id:uid(),type:'door',x:b.x+gap+i*(ww+gap),z:b.z+bottom,w:ww,h:hh,depth:t,t,door_inset:inset,door_opening:i%2===0?'left':'right',source:'zone_doors',zone_id:b.id,locked:false});$('manageDoors').checked=true;render();setStatus(n+' dyer u krijuan në zonën '+zonePath(b)+'. Secilën mund ta lëvizësh me maus ose dimensione.');}
      function applyZoneRods(){let b=activeBayObj(),n=clamp(parseInt($('zoneRodCount').value||1),1,2),left=clamp(num($('zoneRodLeft').value,35),0,b.w/2),right=clamp(num($('zoneRodRight').value,35),0,b.w/2),manual=Math.max(0,num($('zoneRodLength').value,0)),avail=Math.max(60,b.w-left-right),len=manual>0?Math.min(manual,avail):avail,ry=clamp(num($('zoneRodY').value,280),20,state.env.depth-20),dia=clamp(num($('zoneRodDia').value,25),10,80);removeZoneType('rod',true);for(let i=0;i<n;i++){let top=num($(i===0?'zoneRodTop1':'zoneRodTop2').value,i===0?350:1200),z=clamp(snap(b.z+b.h-top),b.z+20,b.z+b.h-20);state.elements.push({id:uid(),type:'rod',x:b.x+left,z,w:len,h:dia,depth:dia,t:dia,rod_y:ry,rod_diameter:dia,source:'zone_rods',zone_id:b.id,locked:false})}render();setStatus(n+' varëse me dimensione u aplikuan vetëm në zonën '+zonePath(b)+'.');}
      function applyZoneTopShelf(){let b=activeBayObj(),t=clamp(num($('zoneTopShelfT').value,18),6,50),top=clamp(num($('zoneTopShelfOffset').value,250),0,b.h-t),z=snap(b.z+b.h-top-t);state.elements.push({id:uid(),type:'shelf',x:b.x,z,w:b.w,h:t,depth:state.env.depth,t,shelf_kind:'fixed',source:'zone_top_shelf',zone_id:b.id,locked:false});render();setStatus('Rafti fiks u vendos '+top+' mm nga lart e zonës '+zonePath(b)+'.');}
      function addShelfAtExactTop(){applyZoneTopShelf()}
      function applyZonePreset(){let p=$('zonePreset').value;['shelf','drawer','rod'].forEach(t=>removeZoneType(t,true));if(p==='shelves'){$('zoneShelfCount').value=5;applyZoneShelves()}else if(p==='long_hang'){$('zoneRodCount').value=1;$('zoneRodTop1').value=350;applyZoneRods();applyZoneTopShelf()}else if(p==='double_hang'){$('zoneRodCount').value=2;$('zoneRodTop1').value=350;$('zoneRodTop2').value=1200;applyZoneRods();applyZoneTopShelf()}else if(p==='drawers_hang'){$('zoneDrawerCount').value=4;$('zoneDrawerH').value=720;applyZoneDrawers();$('zoneRodCount').value=1;$('zoneRodTop1').value=950;applyZoneRods();applyZoneTopShelf()}else if(p==='drawers_shelves'){$('zoneDrawerCount').value=4;$('zoneDrawerH').value=720;applyZoneDrawers();$('zoneShelfCount').value=4;$('zoneShelfTop').value=250;$('zoneShelfBottom').value=100;applyZoneShelves()}else if(p==='linen'){$('zoneShelfCount').value=8;$('zoneShelfTop').value=180;$('zoneShelfBottom').value=180;applyZoneShelves()}setStatus('Moduli industrial u aplikua në zonën aktive në CAD.');}
      function copyZone(){let b=activeBayObj();zoneClipboard=state.elements.filter(e=>!e.zone_boundary&&e.type!=='divider'&&(e.zone_id===b.id||inBay(e,b))).map(e=>{let c=deep(e);c.x-=b.x;c.z-=b.z;return c});setStatus((zoneClipboard||[]).length+' elemente u kopjuan nga zona '+zonePath(b)+'.');}
      function pasteZone(){let b=activeBayObj();if(!zoneClipboard||!zoneClipboard.length)return setStatus('Nuk ka zonë të kopjuar.');['shelf','drawer','rod'].forEach(t=>removeZoneType(t,true));zoneClipboard.forEach(src=>{let c=deep(src);c.id=uid();c.x=b.x+c.x;c.z=b.z+c.z;c.w=Math.min(c.w,b.w-Math.max(0,c.x-b.x));c.h=Math.min(c.h,b.h-Math.max(0,c.z-b.z));c.zone_id=b.id;c.source='zone_paste';state.elements.push(c)});render();setStatus('Konfigurimi u ngjit në zonën '+zonePath(b)+'.');}
      function startPlacement(mode){placementMode=mode;placementPoint=null;['optShelf','optSeries','optDrawer','optRod','optDivider'].forEach(id=>{let n=$(id);if(n)n.classList.remove('active')});let id=mode==='shelf'?'optShelf':mode==='series'?'optSeries':mode==='drawer'?'optDrawer':mode==='rod'?'optRod':'optDivider';if($(id))$(id).classList.add('active');let h=$('placeHint');h.classList.add('show');h.textContent=mode==='series'?'Kliko brenda zonës për të aplikuar numrin e rafteve. Aktivizohet shpërndarja automatike sipas distancës nga fundi/lart.':'Lëvize mausin brenda zonës: shfaqet parapamja blu. Kliko për ta vendosur elementin; pastaj rregullo dimensionet te paneli i djathtë. Shtyp Anulo vendosjen për të dalë.';let s=$('svg');s.style.cursor='crosshair';setStatus('Mënyra e vendosjes aktive: '+({shelf:'raft',series:'seri raftesh',drawer:'sirtarë',rod:'shufër',divider:'ndarje vertikale',filler_left:'llajsne majtas',filler_right:'llajsne djathtas',filler_top:'llajsne lart',foot:'këmbë'}[mode])+'. Lëvize mausin mbi zonë dhe kliko.');render()}
      function cancelPlacement(){placementMode=null;placementPoint=null;document.querySelectorAll('.optionCard').forEach(n=>n.classList.remove('active'));$('placeHint').classList.remove('show');$('svg').style.cursor='';render();setStatus('Mënyra e vendosjes u anulua.')}
      function placementMove(ev){if(!placementMode)return;let p=svgPoint(ev);placementPoint=p;activeBay=bayForPoint(p.x,p.z);render()}
      function placementClick(ev){if(!placementMode)return;if(ev.target&&ev.target.dataset&&ev.target.dataset.id)return;let p=svgPoint(ev),b=bays()[bayForPoint(p.x,p.z)]||activeBayObj(),t=num(state.env.panel,18),mode=placementMode;if(mode==='series'){let n=clamp(parseInt($('placeCount').value||5),1,24),bottom=clamp(num($('placeBottom').value,100),0,b.h),top=clamp(num($('placeTop').value,100),0,b.h-bottom),usable=b.h-bottom-top-t;if(usable<0)return setStatus('Distancat nga lart/fundi janë më të mëdha se zona.');state.elements=state.elements.filter(e=>!(e.type==='shelf'&&e.source==='mouse_series'&&e.zone_id===b.id));for(let i=0;i<n;i++){let z;if($('placeAuto').checked)z=b.z+bottom+(i+1)*(Math.max(0,b.h-bottom-top-t)/(n+1));else z=b.z+bottom+i*(num($('placeGap').value,250)+t);z=clamp(snap(z),b.z,b.z+b.h-t);state.elements.push({id:uid(),type:'shelf',x:b.x,z,w:b.w,h:t,depth:state.env.depth,t,shelf_kind:'movable',source:'mouse_series',zone_id:b.id,locked:false})}setStatus(n+' rafte u shpërndanë në mënyrë '+($('placeAuto').checked?'proporcionale':'me hap të përcaktuar')+' në zonën '+zonePath(b)+'.');}
      else if(mode==='shelf'){let z=clamp(snap(p.z-t/2),b.z,b.z+b.h-t);let e={id:uid(),type:'shelf',x:b.x,z,w:b.w,h:t,depth:state.env.depth,t,shelf_kind:'movable',source:'mouse_placed',zone_id:b.id,locked:false};state.elements.push(e);selectedId=e.id;setStatus('Rafti u vendos te '+Math.round(z-b.z)+' mm nga fundi i zonës.');}
      else if(mode==='drawer'){let n=clamp(parseInt($('drawerCount').value||4),1,12),hh=Math.min(760,b.h*.45),z=clamp(snap(p.z-hh/2),b.z,b.z+b.h-hh);let e={id:uid(),type:'drawer',x:b.x,z,w:b.w,h:hh,depth:Math.max(250,state.env.depth-45),t:18,count:n,drawer_mode:'full_box',drawer_box_depth:Math.max(250,state.env.depth-45),drawer_side_h:120,drawer_side_t:16,drawer_back_t:16,drawer_bottom_t:8,drawer_front_material:'',drawer_runner:12.5,drawer_gap:3,drawer_front_inset:25,drawer_box_inset:45,drawer_heights:[],drawer_left_panel_w:0,drawer_right_panel_w:0,drawer_filler_t:18,source:'mouse_placed',zone_id:b.id,locked:false};state.elements.push(e);selectedId=e.id;setStatus('Blloku me '+n+' sirtarë u vendos.');}
      else if(mode==='rod'){let z=clamp(snap(p.z),b.z+20,b.z+b.h-20);let e={id:uid(),type:'rod',x:b.x+35,z,w:Math.max(60,b.w-70),h:25,depth:25,t:25,rod_y:280,rod_diameter:25,source:'mouse_placed',zone_id:b.id,locked:false};state.elements.push(e);selectedId=e.id;setStatus('Shufra u vendos në lartësinë e zgjedhur.');}
      else if(mode==='filler_left'||mode==='filler_right'||mode==='filler_top'){let thick=Math.max(18,num($('et').value,18)),e;if(mode==='filler_left')e={id:uid(),type:mode,x:b.x-thick,z:b.z,w:thick,h:b.h,depth:state.env.depth,t:thick,source:'mouse_placed',zone_id:b.id,locked:false};else if(mode==='filler_right')e={id:uid(),type:mode,x:b.x+b.w,z:b.z,w:thick,h:b.h,depth:state.env.depth,t:thick,source:'mouse_placed',zone_id:b.id,locked:false};else e={id:uid(),type:mode,x:b.x,z:b.z+b.h,w:b.w,h:thick,depth:state.env.depth,t:thick,source:'mouse_placed',zone_id:b.id,locked:false};state.elements.push(e);selectedId=e.id;setStatus('Llajsna u vendos. Trashësia minimale 18 mm; ndrysho W/H/D te dimensionet.');}
      else if(mode==='foot'){let e={id:uid(),type:'foot',x:clamp(p.x-25,0,state.env.width-50),z:0,w:50,h:50,depth:50,t:50,source:'mouse_placed',zone_id:b.id,locked:false};state.elements.push(e);selectedId=e.id;setStatus('Këmba u vendos në pikën e zgjedhur. Rregullo dimensionet në panel.');}
      else if(mode==='divider'){let hh=b.h;let x=clamp(snap(p.x-t/2),b.x,b.x+b.w-t),z=clamp(snap(p.z-hh/2),b.z,b.z+b.h-hh);let e={id:uid(),type:'divider',x,z,w:t,h:hh,depth:state.env.depth,t,source:'mouse_placed',zone_id:b.id,locked:false};state.elements.push(e);selectedId=e.id;setStatus('Ndarja u vendos me një klikim. Ndrysho lartësinë H dhe pozicionin X në editorin e djathtë.');}
      if(mode!=='series')cancelPlacement();else{render();showSelected()}render();showSelected();if(mode==='divider'&&selectedId){let editId=selectedId;setTimeout(()=>openQuickEditor(editId),0)}}
      function addDivider(){startPlacement('divider')}
      function addShelf(){let b=activeBayObj(),t=num(state.env.panel,18),e={id:uid(),type:'shelf',x:b.x,z:snap(b.z+b.h/2),w:b.w,h:t,depth:state.env.depth,t,shelf_kind:'movable',source:'new',zone_id:b.id,locked:false};state.elements.push(e);select(e.id)}
      function addShelfSeries(){let b=activeBayObj(),n=clamp(parseInt($('seriesCount').value||5),1,20),t=num(state.env.panel,18);state.elements=state.elements.filter(e=>!(e.type==='shelf'&&e.source==='new_series'&&(e.zone_id===b.id||inBay(e,b))));for(let i=1;i<=n;i++){let z=snap(b.z+i*b.h/(n+1));state.elements.push({id:uid(),type:'shelf',x:b.x,z,w:b.w,h:t,depth:state.env.depth,t,shelf_kind:'movable',source:'new_series',zone_id:b.id,locked:false})}render();setStatus(n+' rafte u shtuan në zonën '+zonePath(b)+'.')}
      function addDrawers(){let b=activeBayObj(),n=clamp(parseInt($('drawerCount').value||4),1,10),block=Math.min(760,b.h*0.45),e={id:uid(),type:'drawer',x:b.x,z:b.z,w:b.w,h:block,depth:Math.max(250,state.env.depth-45),t:18,count:n,drawer_mode:'full_box',drawer_box_depth:Math.max(250,state.env.depth-45),drawer_side_h:120,drawer_side_t:16,drawer_back_t:16,drawer_bottom_t:8,drawer_front_material:'',drawer_runner:12.5,drawer_gap:3,drawer_front_inset:25,drawer_box_inset:45,drawer_heights:[],drawer_left_panel_w:0,drawer_right_panel_w:0,drawer_filler_t:18,source:'new',zone_id:b.id,locked:false};state.elements.push(e);select(e.id)}
      function addRod(){let b=activeBayObj(),e={id:uid(),type:'rod',x:b.x+35,z:snap(b.z+Math.min(1650,b.h-100)),w:Math.max(60,b.w-70),h:25,depth:25,t:25,rod_y:280,rod_diameter:25,source:'new',zone_id:b.id,locked:false};state.elements.push(e);select(e.id)}
      function duplicateSelected(){let e=getSel();if(!e||e.zone_boundary)return;let c=deep(e);c.id=uid();c.x=clamp(snap(c.x+32),0,state.env.width-c.w);c.z=clamp(snap(c.z+32),0,state.env.height-c.h);c.source='new';state.elements.push(c);select(c.id)}
      function deleteSelected(){let e=getSel();if(!e)return;if(e.zone_boundary)return setStatus('Kufiri i zonës hiqet duke bashkuar nën-zonat.');state.elements=state.elements.filter(x=>x.id!==selectedId);selectedId=null;render();showSelected()}
      function toggleLock(){let e=getSel();if(!e||e.zone_boundary)return;e.locked=!e.locked;showSelected();render()}
      function nudge(dx,dz){let e=getSel();if(!e||e.locked||e.zone_boundary)return;let s=Math.max(1,num($('snap').value,32));e.x=clamp(e.x+dx*s,0,state.env.width-e.w);e.z=clamp(e.z+dz*s,0,state.env.height-e.h);activeBay=bayForPoint(e.x+e.w/2,e.z+e.h/2);render();showSelected()}
      function equalShelvesInBay(){let b=activeBayObj(),arr=state.elements.filter(e=>e.type==='shelf'&&!e.zone_boundary&&(e.zone_id===b.id||inBay(e,b)));if(!arr.length)return;arr.sort((a,c)=>a.z-c.z);arr.forEach((e,i)=>{e.x=b.x;e.w=b.w;e.z=snap(b.z+(i+1)*b.h/(arr.length+1));e.zone_id=b.id});render();setStatus('Raftet u shpërndanë baras në zonën '+zonePath(b)+'.')}
      function clearBay(){let b=activeBayObj();state.elements=state.elements.filter(e=>e.zone_boundary||e.locked||e.type==='divider'||!(e.zone_id===b.id||inBay(e,b)));selectedId=null;render();showSelected();setStatus('Zona u pastrua; kufijtë dhe elementet e kyçura u ruajtën.')}
      function metrics(){let a=state.elements;$('mc').textContent=a.length;$('ms').textContent=a.filter(e=>e.type==='shelf'&&!e.zone_boundary).length;$('mv').textContent=a.filter(e=>e.type==='divider').length;$('mx').textContent=a.filter(e=>e.type==='drawer').reduce((s,e)=>s+num(e.count,1),0)}
      function layoutPayload(){return {target_pid:BOOT.target_pid,outer:{w:BOOT.width,h:BOOT.height,d:BOOT.depth,panel:state.env.panel},elements:state.elements,zones:state.zones,settings:{door_type:pendingNewWardrobe?pendingNewWardrobe.doors:'hinged',door_count:pendingNewWardrobe?pendingNewWardrobe.doorCount:2,feet:pendingNewWardrobe?pendingNewWardrobe.feet:false,plinth:pendingNewWardrobe?pendingNewWardrobe.plinth:false,plinth_height:pendingNewWardrobe?pendingNewWardrobe.plinthHeight:100,foot_count:pendingNewWardrobe?pendingNewWardrobe.footCount:4,foot_height:pendingNewWardrobe?pendingNewWardrobe.footHeight:100,foot_diameter:pendingNewWardrobe?pendingNewWardrobe.footDiameter:50,foot_inset:pendingNewWardrobe?pendingNewWardrobe.footInset:70,door_gaps:pendingNewWardrobe?pendingNewWardrobe.doorGaps:{side:3,center:4,top:3,bottom:3},fillers:pendingNewWardrobe?pendingNewWardrobe.fillers:{left:0,right:0,top:0,position:'outside',left_inset:0,right_inset:0,top_inset:0},front_setback:num($('frontSetback').value,20),stayback_setback_mm:20,back_clearance:num($('backClearance').value,8),side_clearance:num($('sideClearance').value,1),snap:num($('snap').value,32),manage_doors:$('manageDoors').checked,material_profile:deep(state.materialProfile||{})}}}
      function saveWardrobeDraft(){
        if(!pendingNewWardrobe){alert('Për draft nga zero, fillimisht kliko KRIJO NGA ZERO dhe PËRGATIT CAD.');return;}
        let payload={schema:'AJ_WARDROBE_DRAFT',version:1,created:new Date().toISOString(),outer:{w:pendingNewWardrobe.w,h:pendingNewWardrobe.h,d:pendingNewWardrobe.d,panel:pendingNewWardrobe.t},wizard:deep(pendingNewWardrobe),elements:deep(state.elements),zones:deep(state.zones),env:deep(state.env),material_profile:deep(state.materialProfile||{}),settings:layoutPayload().settings};
        sketchup.wardrobeSaveDraft(JSON.stringify(payload));
      }
      function loadWardrobeDraft(){sketchup.wardrobeLoadDraft()}
      function acceptDraft(data){
        try{
          if(!data||data.schema!=='AJ_WARDROBE_DRAFT'||data.version!==1)throw new Error('Format drafti i panjohur');
          const a=data.outer||{},w=Number(a.w),h=Number(a.h),d=Number(a.d),t=Number(a.panel);
          if(![w,h,d,t].every(Number.isFinite)||w<400||w>6000||h<700||h>4000||d<300||d>1200||t<8||t>40)throw new Error('Dimensione të pavlefshme në draft');
          if(!Array.isArray(data.elements)||!Array.isArray(data.zones)||data.elements.length>3000||data.zones.length>200)throw new Error('Elemente ose zona të pavlefshme');
          if(!data.env||typeof data.env!=='object'||!data.wizard||!['hinged','none','sliding','glass'].includes(data.wizard.doors))throw new Error('Konfigurim i papërkrahur');
          pendingNewWardrobe=deep(data.wizard);
          state={elements:deep(data.elements),zones:deep(data.zones),references:[],env:deep(data.env),materialProfile:deep(data.material_profile||{})};
          BOOT.target_pid=null;BOOT.width=w;BOOT.height=h;BOOT.depth=d;
          $('mw').textContent=w;$('mh').textContent=h;$('md').textContent=d;$('mi').textContent=Math.round(state.env.width);
          $('target').textContent='DRAFT NGA ZERO — ende jo në SketchUp';$('sourceBadge').textContent='Draft i rikthyer';
          if(data.settings){['frontSetback','backClearance','sideClearance','snap'].forEach(id=>{let key={frontSetback:'front_setback',backClearance:'back_clearance',sideClearance:'side_clearance',snap:'snap'}[id];if(data.settings[key]!==undefined)$(id).value=data.settings[key]});$('manageDoors').checked=!!data.settings.manage_doors}
          selectedId=null;activeBay=0;ensureZones();render();showSelected();materialProfileSummary();setStatus('Drafti CAD u hap. Kontrollo elementet para krijimit në SketchUp.');
        }catch(e){alert('Gabim gjatë hapjes së draftit: '+e.message)}
      }
      // Convert newly placed vertical dividers into real zone boundaries before APPLY.
      // This keeps the CAD preview editable, then commits the split to the zone model.
      function prepareDividerZoneSplits(){
        // Only split once per newly placed element. Never redirect an element whose
        // original zone is inactive into a child bay: that caused tiny extra zones.
        const candidates=(state.elements||[]).filter(e=>e&&!e.zone_boundary&&!e.locked&&['mouse_placed','new'].includes(String(e.source||''))&&['divider','shelf'].includes(String(e.type||''))).slice().sort((a,b)=>(a.type==='divider'?-1:0)-(b.type==='divider'?-1:0)||a.x-b.x||a.z-b.z);
        let converted=0;
        candidates.forEach(e=>{
          if(!(state.zones||[]).length)ensureZones();
          let b=e.zone_id?zoneById(e.zone_id):null;
          // If its assigned zone has already been split, do not guess a nearby zone.
          if(e.zone_id&&(!b||b.active===false))return;
          if(!b){const bi=bayForPoint(e.x+e.w/2,e.z+e.h/2);b=bays()[bi]}
          if(!b||b.active===false)return;
          const ok=e.type==='divider'?splitBayAtDivider(b,num(e.x,0),Math.max(1,num(e.t,e.w)),e.id):splitBayAtShelf(b,e.id);
          if(ok){converted++;e.source='zone_split_applied';}
        });
        if(converted) {render();showSelected();setStatus(converted+' ndarëse/rafte u aplikuan: vetëm zona e synuar u nda, pa krijuar nën-zona të vogla shtesë.');}
        return converted;
      }
      function applyModel(){if(pendingNewWardrobe){prepareDividerZoneSplits();setStatus('CAD i ri: duke krijuar garderobën në SketchUp me të gjitha llajsnet, panelet dhe ndarjet...');sketchup.wardrobeCreate(JSON.stringify(layoutPayload()));return;}prepareDividerZoneSplits();setStatus('Duke aplikuar layout-in dhe ndarjet e zonave në model...');sketchup.wardrobeApply(JSON.stringify(layoutPayload()))} function createNew(){prepareDividerZoneSplits();setStatus('Duke krijuar garderobën e re me zonat e ndara...');sketchup.wardrobeCreate(JSON.stringify(layoutPayload()))} function refreshTarget(){sketchup.wardrobeRefresh()} function resetFromModel(){refreshTarget()}
      function loadPreset(){let p=(BOOT.presets||[]).find(x=>x.id===$('preset').value);if(!p)return;state.elements=[];state.zones=[];let t=num(state.env.panel,18),scale=state.env.width/1800.0;(p.dividers||[]).forEach(x=>state.elements.push({id:uid(),type:'divider',x:clamp(x*scale,0,state.env.width-t),z:0,w:t,h:state.env.height,depth:state.env.depth,t,source:'preset',locked:false}));ensureZones();let bs=bays();(p.shelves||[]).forEach(a=>{let b=bs[a[0]];if(!b)return;for(let i=1;i<=a[1];i++)state.elements.push({id:uid(),type:'shelf',x:b.x,z:snap(b.z+i*b.h/(a[1]+1)),w:b.w,h:t,depth:state.env.depth,t,shelf_kind:'movable',source:'preset',zone_id:b.id,locked:false})});(p.drawers||[]).forEach(a=>{let b=bs[a[0]];if(b)state.elements.push({id:uid(),type:'drawer',x:b.x,z:b.z,w:b.w,h:Math.min(760,b.h*.45),depth:Math.max(250,state.env.depth-45),t:18,count:a[1],drawer_mode:'full_box',drawer_box_depth:Math.max(250,state.env.depth-45),drawer_side_h:120,drawer_side_t:16,drawer_back_t:16,drawer_bottom_t:8,drawer_front_material:'',drawer_runner:12.5,drawer_gap:3,drawer_front_inset:25,drawer_box_inset:45,drawer_heights:[],drawer_left_panel_w:0,drawer_right_panel_w:0,drawer_filler_t:18,source:'preset',zone_id:b.id,locked:false})});(p.rods||[]).forEach(i=>{let b=bs[i];if(b)state.elements.push({id:uid(),type:'rod',x:b.x+35,z:snap(b.z+Math.min(1650,b.h-100)),w:Math.max(60,b.w-70),h:25,depth:25,t:25,rod_y:280,rod_diameter:25,source:'preset',zone_id:b.id,locked:false})});selectedId=null;activeBay=0;render();showSelected();setStatus('Preset u ngarkua në CAD. Modeli nuk ndryshon pa APLIKO.')}
      window.addEventListener('pointermove',dragMove,true);window.addEventListener('pointerup',dragEnd,true);window.addEventListener('pointercancel',dragEnd,true);window.addEventListener('blur',dragEnd);
      window.AJWardrobe={openDraft:acceptDraft,draftSaved:path=>setStatus('Drafti u ruajt: '+path),bootstrap:init,result:r=>{setStatus(r.message||'U krye.');if(r.bootstrap)init(r.bootstrap)},error:s=>{setStatus('GABIM: '+s);alert(s)}};document.addEventListener('DOMContentLoaded',()=>sketchup.wardrobeReady());
      </script></body></html>
      HTML
    end

    def show(inst=nil)
      inst ||= find_target
      # Create-from-zero mode: no existing SketchUp component is required.
      @target_pid = inst && inst.valid? ? persistent_id(inst) : nil
      if @dialog && @dialog.visible?
        push_bootstrap
        @dialog.bring_to_front
        return
      end
      @dialog=UI::HtmlDialog.new(dialog_title:'ARMENDI — Garderoba PRO Industrial v5.6.87',preferences_key:'ArmendiWardrobeIndustrialV55',scrollable:false,resizable:true,width:1320,height:820,min_width:1050,min_height:680,style:UI::HtmlDialog::STYLE_DIALOG)
      @dialog.set_html(html)
      bind_callbacks(@dialog)
      @dialog.show
    rescue => e
      UI.messagebox("Garderoba PRO nuk u hap.\n\n#{e.class}: #{e.message}")
    end

    def push_bootstrap
      inst=find_target(@target_pid)
      payload=JSON.generate(bootstrap_payload(inst))
      @dialog.execute_script("window.AJWardrobe && window.AJWardrobe.bootstrap(#{payload});") if @dialog
    rescue
      nil
    end

    def bind_callbacks(dialog)
      dialog.add_action_callback('wardrobeReady'){|_c| push_bootstrap}
      dialog.add_action_callback('wardrobeRefresh') do |_c|
        inst=find_target
        @target_pid=persistent_id(inst) if inst
        push_bootstrap
      end
      dialog.add_action_callback('wardrobeOpenMaterialFinder') do |_c,key|
        begin
          open_material_finder_for_key(key.to_s)
        rescue => e
          dialog.execute_script("window.AJWardrobe.error(#{JSON.generate(e.message)});") rescue nil
        end
      end
      dialog.add_action_callback('wardrobeSaveMaterials') do |_c,raw|
        begin
          result=save_material_profile(JSON.parse(raw.to_s))
          result['bootstrap']=bootstrap_payload(find_target(result['target_pid']))
          dialog.execute_script("window.AJWardrobe.result(#{JSON.generate(result)});")
        rescue => e
          dialog.execute_script("window.AJWardrobe.error(#{JSON.generate(e.message)});")
        end
      end
      dialog.add_action_callback('wardrobeApply') do |_c,raw|
        begin
          result=apply_layout(JSON.parse(raw.to_s))
          result['bootstrap']=bootstrap_payload(find_target(result['target_pid']))
          dialog.execute_script("window.AJWardrobe.result(#{JSON.generate(result)});")
        rescue => e
          dialog.execute_script("window.AJWardrobe.error(#{JSON.generate(e.message)});")
        end
      end
      dialog.add_action_callback('wardrobeSaveDraft') do |_c,raw|
        begin
          data=JSON.parse(raw.to_s)
          raise 'Draft i pavlefshëm' unless data.is_a?(Hash) && data['schema']=='AJ_WARDROBE_DRAFT' && data['version']==1
          path=UI.savepanel('Ruaj projektin Garderoba PRO',nil,'Garderoba_PRO_Draft.json')
          if path
            path += '.json' unless path.downcase.end_with?('.json')
            File.binwrite(path,JSON.pretty_generate(data))
            dialog.execute_script("window.AJWardrobe.draftSaved(#{JSON.generate(path)});")
          end
        rescue => e
          dialog.execute_script("window.AJWardrobe.error(#{JSON.generate(e.message)});") rescue nil
        end
      end
      dialog.add_action_callback('wardrobeLoadDraft') do |_c|
        begin
          path=UI.openpanel('Hap projektin Garderoba PRO',nil,'*.json')
          if path
            raise 'Skedari është tepër i madh' if File.size(path)>5_000_000
            data=JSON.parse(File.binread(path))
            raise 'Ky nuk është draft i Garderoba PRO' unless data.is_a?(Hash) && data['schema']=='AJ_WARDROBE_DRAFT' && data['version']==1
            dialog.execute_script("window.AJWardrobe.openDraft(#{JSON.generate(data)});")
          end
        rescue => e
          dialog.execute_script("window.AJWardrobe.error(#{JSON.generate(e.message)});") rescue nil
        end
      end
      dialog.add_action_callback('wardrobeCreate') do |_c,raw|
        begin
          result=create_new(JSON.parse(raw.to_s))
          result['bootstrap']=bootstrap_payload(find_target(result['target_pid']))
          dialog.execute_script("window.AJWardrobe.result(#{JSON.generate(result)});")
        rescue => e
          dialog.execute_script("window.AJWardrobe.error(#{JSON.generate(e.message)});")
        end
      end
    end

    def make_nested_unique!(entities, depth=0)
      return if depth>8
      entities.to_a.each do |e|
        next unless e.valid?
        if e.is_a?(Sketchup::ComponentInstance)
          begin
            e.make_unique if e.definition.instances.length>1 && e.respond_to?(:make_unique)
          rescue
          end
          make_nested_unique!(e.definition.entities,depth+1)
        elsif e.is_a?(Sketchup::Group)
          make_nested_unique!(e.entities,depth+1)
        end
      end
    rescue
      nil
    end

    def cleanup_unused_wardrobe_definitions!
      model=Sketchup.active_model
      4.times do
        victims=model.definitions.to_a.select do |d|
          marked=(d.get_attribute(GEN_DICT,'wardrobe_part_definition',false) rescue false) ||
                 (d.get_attribute(GEN_DICT,'drawer_box_assembly',false) rescue false)
          marked && d.instances.empty?
        end
        break if victims.empty?
        victims.each { |d| model.definitions.remove(d) rescue nil }
      end
      true
    rescue
      false
    end

    def remove_generated(definition)
      victims=definition.entities.to_a.select{|e|(e.is_a?(Sketchup::Group)||e.is_a?(Sketchup::ComponentInstance)) && (e.get_attribute(GEN_DICT,'generated',false) rescue false)}
      victims.each{|e|e.erase! if e.valid?}; victims.length
    end

    def erase_original_editable_layout!(definition)
      records=collect_part_records(definition.entities)
      env=infer_envelope(definition,records)
      victims=records.select{|r|%w[divider shelf].include?(classify_record(r,env)) && !(r['generated'])}.map{|r|r['entity']}.uniq
      # only erase leaf part entities; carcass/front/back are excluded by classify_record.
      victims.each{|e|e.erase! if e && e.valid?}
      victims.length
    rescue
      0
    end

    def erase_original_fronts!(definition)
      records=collect_part_records(definition.entities)
      victims=records.select do |r|
        r['role'].to_s=='Front' && !(r['generated'])
      end.map{|r|r['entity']}.uniq
      victims.each{|e|e.erase! if e && e.valid?}
      victims.length
    rescue
      0
    end

    def body_material(definition)
      parts=aj.part_entities_recursive(definition.entities) rescue []
      ref=parts.find{|e|%w[SideLeft SideRight Shelf Bottom Top Divider].include?(e.get_attribute(aj::PART_DICT,'role','').to_s)}
      if ref
        mat=ref.material rescue nil
        mat ||= (ref.entities.grep(Sketchup::Face).map(&:material).compact.first rescue nil) if ref.is_a?(Sketchup::Group)
        return mat if mat
      end
      aj.material_for(Sketchup.active_model,'WARDROBE_BODY','#E6E8EB')
    rescue
      aj.material_for(Sketchup.active_model,'WARDROBE_BODY','#E6E8EB')
    end

    def front_material(definition)
      parts=aj.part_entities_recursive(definition.entities) rescue []
      ref=parts.find{|e|e.get_attribute(aj::PART_DICT,'role','').to_s=='Front'}
      return ref.material if ref && ref.material
      aj.material_for(Sketchup.active_model,'WARDROBE_FRONT','#F2F0EB')
    rescue
      aj.material_for(Sketchup.active_model,'WARDROBE_FRONT','#F2F0EB')
    end

    def attrs(code,name,role,length,width,thickness,extra={})
      h={'code'=>code,'name'=>name,'role'=>role,'material'=>'','decor'=>'','grain'=>'auto','edge_json'=>'{}','cut_length_mm'=>length.to_f.round(2),'cut_width_mm'=>width.to_f.round(2),'cut_thickness_mm'=>thickness.to_f.round(2),'nestable'=>true,'wardrobe_designer'=>true,'wardrobe_designer_version'=>VERSION,'source'=>'wardrobe_pro','wardrobe_component_part'=>true}
      extra.each{|k,v|h[k.to_s]=v};h
    end

    # Every panel created by Garderoba PRO is a REAL SketchUp ComponentInstance.
    # This is essential for Component Finder -> Garderoba PRO -> Cut List/Nesting:
    # the same production engine that sees the original Component Finder leaf parts
    # can now see shelves/dividers/fronts/drawer parts generated by this editor.
    def promote_group_to_part_component(group, code, name, role, metadata={})
      return group unless group && group.valid?
      inst = group.respond_to?(:to_component) ? group.to_component : group
      metadata.each { |k,v| inst.set_attribute(aj::PART_DICT,k.to_s,v) unless v.nil? } if inst.respond_to?(:set_attribute)
      if inst.is_a?(Sketchup::ComponentInstance)
        inst.name = name.to_s unless name.to_s.empty?
        begin
          safe = name.to_s.gsub(/[\\\/\:\*\?"\<\>\|]+/,' ').strip
          safe = role.to_s if safe.empty?
          inst.definition.name = "AJWD #{code} — #{safe}"
          inst.definition.set_attribute(GEN_DICT,'wardrobe_part_definition',true)
          inst.definition.set_attribute(GEN_DICT,'part_code',code.to_s)
          metadata.each { |k,v| inst.definition.set_attribute(aj::PART_DICT,k.to_s,v) unless v.nil? }
          inst.definition.set_attribute(aj::PART_DICT,'wardrobe_component_part',true)
          inst.definition.set_attribute(aj::PART_DICT,'source','wardrobe_pro')
          inst.set_attribute(aj::PART_DICT,'wardrobe_component_part',true)
          inst.set_attribute(aj::PART_DICT,'source','wardrobe_pro')
        rescue
        end
      end
      inst
    rescue
      group
    end

    def add_panel(entities,x,y,z,dx,dy,dz,material,role,code,name,extra={})
      dims=[dx.abs,dy.abs,dz.abs].sort.reverse
      metadata=attrs(code,name,role,dims[0],dims[1],dims[2],extra)
      group=aj.add_poly_box(entities,aj.box_vertices_mm(x,y,z,dx,dy,dz),material,metadata)
      inst=promote_group_to_part_component(group,code,name,role,metadata)
      metadata.each{|k,v|inst.set_attribute(aj::PART_DICT,k.to_s,v) unless v.nil?} if inst && inst.respond_to?(:set_attribute)
      inst
    end

    def promote_drawer_box_component(group, drawer_index, zone_id='')
      return group unless group && group.valid?
      inst=group.respond_to?(:to_component) ? group.to_component : group
      if inst.is_a?(Sketchup::ComponentInstance)
        inst.name="Kuti sirtari #{drawer_index} — Garderoba PRO"
        begin
          inst.definition.name="AJWD Kuti Sirtari #{drawer_index} — #{Time.now.to_i}"
          inst.definition.set_attribute(GEN_DICT,'drawer_box_assembly',true)
        rescue
        end
        inst.set_attribute(GEN_DICT,'drawer_box_assembly',true)
        inst.set_attribute(GEN_DICT,'drawer_index',drawer_index)
        inst.set_attribute(GEN_DICT,'zone_id',zone_id.to_s)
      end
      inst
    rescue
      group
    end

    def normalize_elements(req,env)
      rows=Array(req['elements']).first(240).map do |e|
        type=e['type'].to_s
        next unless %w[divider shelf drawer rod door filler_left filler_right filler_top foot].include?(type)
        external=%w[filler_left filler_right filler_top].include?(type); x=external ? [[e['x'].to_f,-100000.0].max,100000.0].min : [[e['x'].to_f,0].max,env['width']-1].min; z=external ? [[e['z'].to_f,-100000.0].max,100000.0].min : [[e['z'].to_f,0].max,env['height']-1].min
        w=external ? [[e['w'].to_f,1].max,100000.0].min : [[e['w'].to_f,1].max,env['width']-x].min; h=external ? [[e['h'].to_f,1].max,100000.0].min : [[e['h'].to_f,1].max,env['height']-z].min
        depth=[[e['depth'].to_f,25].max,100000.0].min; t=%w[filler_left filler_right filler_top].include?(type) ? [e['t'].to_f,18.0].max : [[e['t'].to_f,6].max,80].min
        n=[[e['count'].to_i,1].max,12].min
        heights=Array(e['drawer_heights']).map(&:to_f).select{|v|v>20}.first(n)
        {'id'=>e['id'].to_s,'type'=>type,'x'=>x,'z'=>z,'w'=>w,'h'=>h,'depth'=>depth,'t'=>t,'locked'=>!!e['locked'],
         'count'=>n,'shelf_kind'=>e['shelf_kind'].to_s,
         'drawer_mode'=>(%w[full_box fronts_only side_panels].include?(e['drawer_mode'].to_s) ? e['drawer_mode'].to_s : 'full_box'),
         'drawer_box_depth'=>[[e['drawer_box_depth'].to_f>0 ? e['drawer_box_depth'].to_f : depth,120].max,env['depth']].min,
         'drawer_side_h'=>[[e['drawer_side_h'].to_f>0 ? e['drawer_side_h'].to_f : 120,50].max,500].min,
         'drawer_side_t'=>[[e['drawer_side_t'].to_f>0 ? e['drawer_side_t'].to_f : 16,6].max,30].min,
         'drawer_back_t'=>[[e['drawer_back_t'].to_f>0 ? e['drawer_back_t'].to_f : 16,3].max,30].min,
         'drawer_bottom_t'=>[[e['drawer_bottom_t'].to_f>0 ? e['drawer_bottom_t'].to_f : 8,3].max,25].min,
         'drawer_front_material'=>e['drawer_front_material'].to_s,
         'drawer_runner'=>[[e['drawer_runner'].to_f,0].max,50].min,
         'drawer_left_panel_w'=>[[e['drawer_left_panel_w'].to_f,0].max,env['width']*0.45].min,
         'drawer_right_panel_w'=>[[e['drawer_right_panel_w'].to_f,0].max,env['width']*0.45].min,
         'drawer_filler_t'=>18.0,
         'drawer_panel_t'=>[[e['drawer_panel_t'].to_f>0 ? e['drawer_panel_t'].to_f : 36,6].max,60].min,
         'drawer_panel_d'=>[[e['drawer_panel_d'].to_f>0 ? e['drawer_panel_d'].to_f : 450,100].max,env['depth']].min,
         'drawer_panel_h'=>[[e['drawer_panel_h'].to_f>0 ? e['drawer_panel_h'].to_f : 600,80].max,env['height']].min,
         'drawer_gap'=>[[e['drawer_gap'].to_f,0].max,20].min,
         'drawer_heights'=>heights,
         'drawer_front_inset'=>[[e['drawer_front_inset'].to_f,0].max,[env['depth']-30,0].max].min,
         'drawer_box_inset'=>[[e['drawer_box_inset'].to_f>0 ? e['drawer_box_inset'].to_f : 45.0,0].max,[env['depth']-120,0].max].min,
         'door_inset'=>[[e['door_inset'].to_f,0].max,[env['depth']-20,0].max].min,
         'door_opening'=>(%w[left right fixed].include?(e['door_opening'].to_s) ? e['door_opening'].to_s : 'left'),
         'rod_y'=>[[e['rod_y'].to_f>0 ? e['rod_y'].to_f : 280,20].max,[env['depth']-20,20].max].min,
         'rod_diameter'=>[[e['rod_diameter'].to_f>0 ? e['rod_diameter'].to_f : t,10].max,80].min,
         'zone_id'=>e['zone_id'].to_s,'zone_boundary'=>!!e['zone_boundary'],'parent_zone_id'=>e['parent_zone_id'].to_s}
      end.compact
      rows
    end

    def normalize_zones(req,env)
      ids={}
      Array(req['zones']).first(180).map.with_index do |z,i|
        id=z['id'].to_s.empty? ? "Z#{i+1}" : z['id'].to_s
        x=[[z['x'].to_f,0].max,env['width']-1].min; zz=[[z['z'].to_f,0].max,env['height']-1].min
        w=[[z['w'].to_f,40].max,env['width']-x].min; h=[[z['h'].to_f,40].max,env['height']-zz].min
        row={'id'=>id,'parent_id'=>(z['parent_id'].to_s.empty? ? nil : z['parent_id'].to_s),'x'=>x,'z'=>zz,'w'=>w,'h'=>h,'level'=>[[z['level'].to_i,0].max,12].min,'name'=>z['name'].to_s,'active'=>(z['active'] != false),'split_axis'=>(%w[v h].include?(z['split_axis'].to_s) ? z['split_axis'].to_s : nil)}
        ids[id]=true; row
      end
    end

    def material_by_name(name, fallback=nil)
      n=name.to_s.strip
      return fallback if n.empty?
      mats=Sketchup.active_model.materials
      found=mats[n] rescue nil
      found ||= mats.to_a.find{|m|m.display_name.to_s==n || m.name.to_s==n} rescue nil
      found || fallback
    rescue
      fallback
    end

    MATERIAL_PROFILE_KEYS = %w[body side_left side_right bottom top back shelf divider filler drawer_side drawer_back drawer_bottom drawer_front front].freeze


    def open_material_finder_for_key(key)
      key=key.to_s
      raise 'Roli i materialit nuk është valid.' unless MATERIAL_PROFILE_KEYS.include?(key)
      inst=find_target(@target_pid)
      raise 'Selekto garderobën/dollapin para Material Finder.' unless inst && inst.valid?
      if defined?(::ArmendiEditionDizajni3D::VendorLoader)
        ::ArmendiEditionDizajni3D::VendorLoader.load_component_finder
      end
      raise 'Material Finder i sistemit kryesor nuk u ngarkua.' unless defined?(::ArmendComponentFinder)
      context={'pid'=>persistent_id(inst),'key'=>key,'source'=>'wardrobe_pro'}
      ::ArmendComponentFinder.open_materials_dialog(context)
      true
    end

    def apply_external_material_path(req)
      key=req['key'].to_s
      raise 'Roli i materialit nuk është valid.' unless MATERIAL_PROFILE_KEYS.include?(key)
      inst=find_target(req['pid']||@target_pid)
      raise 'Garderoba nuk u gjet.' unless inst && inst.valid?
      path=req['path'].to_s
      mat=aj.sketchup_material_from_external_path(path)
      raise 'Materiali nuk u krijua.' unless mat
      model=Sketchup.active_model
      model.start_operation('Garderoba PRO - Material Finder',true)
      inst.make_unique if inst.respond_to?(:make_unique)
      d=inst.definition
      profile=wardrobe_material_profile(d)
      profile[key]=mat.display_name.to_s
      d.set_attribute(GEN_DICT,'material_profile_json',JSON.generate(profile))
      d.set_attribute(GEN_DICT,'material_profile_version',VERSION)
      apply_material_profile_to_parts!(d,profile)
      persist_wardrobe_production!(d)
      model.commit_operation
      @target_pid=persistent_id(inst)
      model.active_view.invalidate
      aj.refresh_ui rescue nil
      push_bootstrap
      true
    rescue => e
      model.abort_operation rescue nil
      raise e
    end

    def normalize_material_profile(raw)
      h=raw.is_a?(Hash) ? raw : {}
      out={}
      MATERIAL_PROFILE_KEYS.each{|k| out[k]=h[k].to_s.strip}
      out
    rescue
      MATERIAL_PROFILE_KEYS.each_with_object({}){|k,o|o[k]=''}
    end

    def wardrobe_material_profile(definition)
      raw=definition ? definition.get_attribute(GEN_DICT,'material_profile_json','{}').to_s : '{}'
      begin
        parsed=JSON.parse(raw)
      rescue
        parsed={}
      end
      normalize_material_profile(parsed)
    rescue
      normalize_material_profile({})
    end

    def material_for_profile(profile,key,fallback=nil)
      p=normalize_material_profile(profile)
      name=p[key.to_s].to_s
      name=p['body'].to_s if name.empty? && %w[side_left side_right bottom top shelf divider filler drawer_side drawer_back drawer_bottom].include?(key.to_s)
      material_by_name(name,fallback)
    rescue
      fallback
    end

    def material_name_for_profile(profile,key)
      p=normalize_material_profile(profile)
      name=p[key.to_s].to_s
      name=p['body'].to_s if name.empty? && %w[side_left side_right bottom top shelf divider filler drawer_side drawer_back drawer_bottom].include?(key.to_s)
      name
    rescue
      ''
    end

    def role_material_profile_key(role)
      case role.to_s
      when 'SideLeft' then 'side_left'
      when 'SideRight' then 'side_right'
      when 'Bottom' then 'bottom'
      when 'Top' then 'top'
      when 'Back' then 'back'
      when 'Shelf','ShelfFixed','ShelfMovable' then 'shelf'
      when 'Divider' then 'divider'
      when 'FillerPanel' then 'filler'
      when 'DrawerSide' then 'drawer_side'
      when 'DrawerBack' then 'drawer_back'
      when 'DrawerBottom' then 'drawer_bottom'
      when 'Drawer','DrawerFront' then 'drawer_front'
      when 'Front','Door' then 'front'
      when 'Stretcher','Crossbar','Panel','Plinth','ToeKick','BasePanel','BodyPanel' then 'body'
      else nil
      end
    end

    def paint_part_material!(entity, material, logical_name='')
      return false unless entity && entity.valid? && material
      begin entity.material=material if entity.respond_to?(:material=); rescue; end
      ents=child_entities(entity)
      if ents
        ents.grep(Sketchup::Face).each do |f|
          begin f.material=material; f.back_material=material; rescue; end
        end
      end
      lname=logical_name.to_s.strip
      lname=material.display_name.to_s if lname.empty? && material.respond_to?(:display_name)
      begin entity.set_attribute(aj::PART_DICT,'material',lname); rescue; end
      if entity.is_a?(Sketchup::ComponentInstance)
        begin entity.definition.set_attribute(aj::PART_DICT,'material',lname); rescue; end
      end
      true
    rescue
      false
    end

    def apply_material_profile_to_parts!(definition, profile)
      p=normalize_material_profile(profile)
      changed=0
      (aj.part_entities_recursive(definition.entities) rescue []).each do |e|
        next unless e && e.valid?
        role=e.get_attribute(aj::PART_DICT,'role','').to_s rescue ''
        key=role_material_profile_key(role)
        next unless key
        # A drawer front can carry an explicit per-element material; it has priority.
        explicit=(e.get_attribute(aj::PART_DICT,'drawer_front_material','').to_s rescue '') if role=='Drawer'
        selected=explicit.to_s.strip
        selected=material_name_for_profile(p,key) if selected.empty?
        next if selected.empty?
        mat=material_by_name(selected,nil)
        next unless mat
        changed+=1 if paint_part_material!(e,mat,selected)
      end
      definition.set_attribute(GEN_DICT,'material_profile_json',JSON.generate(p))
      definition.set_attribute(GEN_DICT,'material_profile_version',VERSION)
      changed
    rescue => e
      puts("Garderoba PRO material profile warning: #{e.message}")
      0
    end

    def generate_layout(definition,env,elements,settings)
      root=definition.entities.add_group;root.name='AJ WARDROBE — INDUSTRIAL INTERIOR';root.set_attribute(GEN_DICT,'generated',true);root.set_attribute(GEN_DICT,'version',VERSION)
      profile=normalize_material_profile(settings['material_profile'])
      body_fallback=body_material(definition); front_fallback=front_material(definition)
      mat=material_for_profile(profile,'body',body_fallback); front=material_for_profile(profile,'front',front_fallback); hardware=aj.material_for(Sketchup.active_model,'WARDROBE_HARDWARE','#858D98')
      mat_divider=material_for_profile(profile,'divider',mat); mat_shelf=material_for_profile(profile,'shelf',mat); mat_filler=material_for_profile(profile,'filler',mat)
      mat_drawer_side=material_for_profile(profile,'drawer_side',mat); mat_drawer_back=material_for_profile(profile,'drawer_back',mat); mat_drawer_bottom=material_for_profile(profile,'drawer_bottom',mat)
      fs=[[settings['front_setback'].to_f,0].max,env['depth']*0.35].min; bc=[[settings['back_clearance'].to_f,0].max,env['depth']*0.25].min; sc=[[settings['side_clearance'].to_f,0].max,12].min
      y=env['front']+fs; usable=[env['depth']-fs-bc,80.0].max; part=0; shelves=0; divs=0; drawers=0; rods=0
      elements.each do |e|
        case e['type']
        when 'divider'
          part+=1;divs+=1;add_panel(root.entities,env['left']+e['x'],y,env['bottom']+e['z'],e['t'],[e['depth'],usable].min,e['h'],mat_divider,'Divider',"WD5-DIV-#{part}","Ndarje vertikale #{divs}",{'wardrobe_element_id'=>e['id'],'zone_boundary'=>e['zone_boundary'],'zone_id'=>e['zone_id'],'material'=>material_name_for_profile(profile,'divider')})
        when 'shelf'
          part+=1;shelves+=1; x=env['left']+e['x']+sc; width=[e['w']-2*sc,20.0].max; depth=[e['depth'],usable].min
          role=e['shelf_kind']=='movable' ? 'ShelfMovable' : 'Shelf'
          add_panel(root.entities,x,y,env['bottom']+e['z'],width,depth,e['t'],mat_shelf,role,"WD5-SH-#{part}","Raft #{shelves}",{'wardrobe_element_id'=>e['id'],'hole_pitch_mm'=>(e['shelf_kind']=='movable'?32:0),'zone_boundary'=>e['zone_boundary'],'zone_id'=>e['zone_id'],'material'=>material_name_for_profile(profile,'shelf')})
        when 'drawer'
          n=e['count']; gap=e['drawer_gap'].to_f; gap=3.0 if gap<0
          # Optional drawer side panels are decorative/external panels: they sit OUTSIDE
          # the drawer zone, against the wardrobe carcass sides, not between the drawer
          # fronts and the usable opening. Keep drawer/front dimensions tied to the CAD zone.
          zone_x=e['x'].to_f; zone_w=e['w'].to_f
          lp=[[e['drawer_left_panel_w'].to_f,0.0].max,zone_w].min
          rp=[[e['drawer_right_panel_w'].to_f,0.0].max,[zone_w-lp,0.0].max].min
          drawer_x=zone_x+lp
          drawer_w=[zone_w-lp-rp,40.0].max
          filler_t=18.0
          if lp>0.5
            part+=1
            add_panel(root.entities,env['left']+zone_x,env['front']-filler_t,env['bottom']+e['z'],lp,filler_t,e['h'],mat_filler,'FillerPanel',"WD5-FILL-L-#{part}","Panel shtesë sirtari majtas — brenda zonës",{'wardrobe_element_id'=>e['id'],'drawer_filler_side'=>'left','drawer_filler_width_mm'=>lp,'zone_id'=>e['zone_id'],'material'=>material_name_for_profile(profile,'filler')})
          end
          if rp>0.5
            part+=1
            add_panel(root.entities,env['left']+zone_x+zone_w-rp,env['front']-filler_t,env['bottom']+e['z'],rp,filler_t,e['h'],mat_filler,'FillerPanel',"WD5-FILL-R-#{part}","Panel shtesë sirtari djathtas — brenda zonës",{'wardrobe_element_id'=>e['id'],'drawer_filler_side'=>'right','drawer_filler_width_mm'=>rp,'zone_id'=>e['zone_id'],'material'=>material_name_for_profile(profile,'filler')})
          end
          if e['drawer_mode'] == 'side_panels'
            # Two real, independent side panels (not a second carcass), editable in mm.
            pt=e['drawer_panel_t'].to_f; pd=e['drawer_panel_d'].to_f; ph=e['drawer_panel_h'].to_f
            pt=36.0 unless pt>0; pd=450.0 unless pd>0; ph=600.0 unless ph>0
            pt=[[pt,6.0].max,[e['w']/4.0,60.0].min].min
            pd=[[pd,100.0].max,usable].min
            ph=[[ph,80.0].max,[e['h'],env['height']-e['z']].min].min
            yy=env['front']+fs
            part+=1
            add_panel(root.entities,env['left']+e['x']-pt,yy,env['bottom']+e['z'],pt,pd,ph,mat_filler,'FillerPanel',"WD5-SIDE-L-#{part}",'Panel anësor majtas — modul pa korpus',{'wardrobe_element_id'=>e['id'],'zone_id'=>e['zone_id'],'material'=>material_name_for_profile(profile,'filler')})
            part+=1
            add_panel(root.entities,env['left']+e['x']+e['w'],yy,env['bottom']+e['z'],pt,pd,ph,mat_filler,'FillerPanel',"WD5-SIDE-R-#{part}",'Panel anësor djathtas — modul pa korpus',{'wardrobe_element_id'=>e['id'],'zone_id'=>e['zone_id'],'material'=>material_name_for_profile(profile,'filler')})
          end
          custom=Array(e['drawer_heights']).map(&:to_f).select{|v|v>20}
          if custom.length==n && custom.sum + gap*(n-1) <= e['h']+1
            heights=custom
          else
            auto=[(e['h']-gap*(n-1))/n.to_f,60.0].max
            heights=Array.new(n,auto)
          end
          box_d=[[e['drawer_box_depth'].to_f,[e['depth'],usable-20].min].min,120].max
          runner=[[e['drawer_runner'].to_f,0].max,[e['w']/4.0,50].min].min
          bt=[[e['drawer_bottom_t'].to_f,3].max,25].min
          side_t=[[e['drawer_side_t'].to_f,6].max,30].min
          back_t=[[e['drawer_back_t'].to_f,3].max,30].min
          drawer_front_base=material_for_profile(profile,'drawer_front',front)
          drawer_front_mat=material_by_name(e['drawer_front_material'],drawer_front_base)
          side_target=[[e['drawer_side_h'].to_f,50].max,500].min
          cursor=env['bottom']+e['z']
          heights.each_with_index do |fh,j|
            base=cursor; drawers+=1; part+=1
            front_inset=[[e['drawer_front_inset'].to_f,0.0].max,[env['depth']-25.0,0.0].max].min
            add_panel(root.entities,env['left']+drawer_x+2,env['front']-18+front_inset,base,[drawer_w-4,40].max,18,fh,drawer_front_mat,'Drawer',"WD5-DF-#{part}","Front sirtari #{drawers}",{'wardrobe_element_id'=>e['id'],'drawer_index'=>j+1,'front_height_mm'=>fh,'drawer_front_inset_mm'=>front_inset,'drawer_front_material'=>e['drawer_front_material'].to_s,'material'=>(e['drawer_front_material'].to_s.empty? ? material_name_for_profile(profile,'drawer_front') : e['drawer_front_material'].to_s),'zone_id'=>e['zone_id']})
            if e['drawer_mode'] != 'fronts_only'
              side=side_t; bh=[[side_target,fh-24].min,50].max; panel_clear=0.0; bx=env['left']+drawer_x+runner; bw=[drawer_w-2*runner,80].max
              box_inset=[[e['drawer_box_inset'].to_f,0.0].max,[env['depth']-120.0,0.0].max].min
              by=env['front']+box_inset; max_box_d=[env['back']-bc-by,120.0].max; box_d=[box_d,max_box_d].min; bz=base+18
              box_group=root.entities.add_group
              box_group.name="Kuti sirtari #{drawers} — Garderoba PRO"
              box_group.set_attribute(GEN_DICT,'drawer_box_temp',true)
              part+=1;add_panel(box_group.entities,bx,by,bz,side,box_d,bh,mat_drawer_side,'DrawerSide',"WD5-DL-#{part}","Sirtar anësore M #{drawers}",{'wardrobe_element_id'=>e['id'],'drawer_index'=>j+1,'drawer_box_inset_mm'=>box_inset,'drawer_panel_thickness_mm'=>side_t,'zone_id'=>e['zone_id'],'material'=>material_name_for_profile(profile,'drawer_side')})
              part+=1;add_panel(box_group.entities,bx+bw-side,by,bz,side,box_d,bh,mat_drawer_side,'DrawerSide',"WD5-DR-#{part}","Sirtar anësore D #{drawers}",{'wardrobe_element_id'=>e['id'],'drawer_index'=>j+1,'drawer_box_inset_mm'=>box_inset,'drawer_panel_thickness_mm'=>side_t,'zone_id'=>e['zone_id'],'material'=>material_name_for_profile(profile,'drawer_side')})
              part+=1;add_panel(box_group.entities,bx,by+box_d-back_t,bz,bw,back_t,bh,mat_drawer_back,'DrawerBack',"WD5-DB-#{part}","Sirtar prapa #{drawers}",{'wardrobe_element_id'=>e['id'],'drawer_index'=>j+1,'drawer_box_inset_mm'=>box_inset,'drawer_panel_thickness_mm'=>back_t,'zone_id'=>e['zone_id'],'material'=>material_name_for_profile(profile,'drawer_back')})
              part+=1;add_panel(box_group.entities,bx,by,bz,bw,box_d,bt,mat_drawer_bottom,'DrawerBottom',"WD5-D0-#{part}","Sirtar fund #{drawers}",{'wardrobe_element_id'=>e['id'],'drawer_index'=>j+1,'drawer_box_inset_mm'=>box_inset,'drawer_panel_thickness_mm'=>bt,'zone_id'=>e['zone_id'],'material'=>material_name_for_profile(profile,'drawer_bottom')})
              promote_drawer_box_component(box_group,drawers,e['zone_id'])
            end
            cursor += fh + gap
          end
        when 'filler_left','filler_right','filler_top'
          part+=1; fx=env['left']+e['x']; fz=env['bottom']+e['z']; fy=env['front']-e['t'].to_f
          fw=e['w'].to_f; fh=e['h'].to_f; fd=[e['depth'].to_f,100000.0].min
          # Place side/top laths 18 mm forward from their CAD reference so they sit visibly outside the side-panel plane in SketchUp.
          fy -= 18.0 if %w[filler_left filler_right].include?(e['type'])
          add_panel(root.entities,fx,fy,fz,fw,fd,fh,mat_filler,'FillerPanel',"WD5-FILL-CAD-#{part}",({ 'filler_left'=>'Llajsne majtas','filler_right'=>'Llajsne djathtas','filler_top'=>'Llajsne lart' }[e['type']]),{'wardrobe_element_id'=>e['id'],'filler_side'=>e['type'],'panel_thickness_mm'=>e['t'].to_f,'material'=>material_name_for_profile(profile,'filler')})
        when 'foot'
          part+=1; dia=[[e['w'].to_f,18.0].max,200.0].min; fh=[[e['h'].to_f,10.0].max,300.0].min; matfoot=hardware
          add_panel(root.entities,env['left']+e['x'],env['front']+e['depth'].to_f/2.0,env['bottom']-fh, dia,e['depth'].to_f,fh,matfoot,'HardwareFoot',"WD5-FOOT-CAD-#{part}",'Këmbë e vendosur me maus',{'nestable'=>false,'wardrobe_element_id'=>e['id'],'foot_height_mm'=>fh,'foot_diameter_mm'=>dia})
        when 'door'
          part+=1
          door_t=[[e['t'].to_f,8.0].max,40.0].min
          inset=[[e['door_inset'].to_f,0.0].max,[env['depth']-20.0,0.0].max].min
          add_panel(root.entities,env['left']+e['x'],env['front']-door_t+inset,env['bottom']+e['z'],e['w'],door_t,e['h'],front,'Front',"WD5-DOOR-#{part}","Dera Garderoba PRO #{part}",{'wardrobe_element_id'=>e['id'],'door_inset_mm'=>inset,'opening_side'=>e['door_opening'],'zone_id'=>e['zone_id'],'material'=>material_name_for_profile(profile,'front')})
        when 'rod'
          part+=1;rods+=1;dia=[[e['rod_diameter'].to_f,10].max,80].min; ry=[[e['rod_y'].to_f,20].max,[usable-20,20].max].min
          add_panel(root.entities,env['left']+e['x'],env['front']+ry,env['bottom']+e['z'],[e['w'],40].max,dia,dia,hardware,'HardwareRail',"WD5-ROD-#{part}","Shufër rrobash #{rods}",{'nestable'=>false,'wardrobe_element_id'=>e['id'],'rod_front_offset_mm'=>ry,'rod_diameter_mm'=>dia,'zone_id'=>e['zone_id']})
        end
      end
      {'parts'=>part,'shelves'=>shelves,'dividers'=>divs,'drawers'=>drawers,'rods'=>rods}
    end

    def entity_material_name(entity)
      mat = entity.material rescue nil
      if !mat && entity.is_a?(Sketchup::Group)
        mat = entity.entities.grep(Sketchup::Face).map { |f| f.material }.compact.first rescue nil
      elsif !mat && entity.is_a?(Sketchup::ComponentInstance)
        mat = entity.definition.entities.grep(Sketchup::Face).map { |f| f.material }.compact.first rescue nil
      end
      mat ? mat.display_name.to_s : ''
    rescue
      ''
    end

    # v5.3.0 — direct rows from real Garderoba PRO part components.
    def generated_component_rows(definition)
      rows=[]; seen={}
      aj.part_entities_recursive(definition.entities).each do |e|
        next unless e && e.valid?
        marked=(e.get_attribute(aj::PART_DICT,'wardrobe_component_part',false) rescue false)
        if !marked && e.is_a?(Sketchup::ComponentInstance)
          marked=(e.definition.get_attribute(aj::PART_DICT,'wardrobe_component_part',false) rescue false) || (e.definition.get_attribute(GEN_DICT,'wardrobe_part_definition',false) rescue false)
        end
        next unless marked
        role=(e.get_attribute(aj::PART_DICT,'role','').to_s rescue '')
        role=(e.definition.get_attribute(aj::PART_DICT,'role','').to_s rescue '') if role.empty? && e.is_a?(Sketchup::ComponentInstance)
        next if role.empty?
        code=(e.get_attribute(aj::PART_DICT,'code','').to_s rescue '')
        code=(e.definition.get_attribute(aj::PART_DICT,'code','').to_s rescue '') if code.empty? && e.is_a?(Sketchup::ComponentInstance)
        next if !code.empty? && seen[code]
        name=(e.get_attribute(aj::PART_DICT,'name','').to_s rescue '')
        name=(e.definition.get_attribute(aj::PART_DICT,'name','').to_s rescue '') if name.empty? && e.is_a?(Sketchup::ComponentInstance)
        l=(e.get_attribute(aj::PART_DICT,'cut_length_mm',0).to_f rescue 0.0); w=(e.get_attribute(aj::PART_DICT,'cut_width_mm',0).to_f rescue 0.0); t=(e.get_attribute(aj::PART_DICT,'cut_thickness_mm',0).to_f rescue 0.0)
        if e.is_a?(Sketchup::ComponentInstance)
          l=e.definition.get_attribute(aj::PART_DICT,'cut_length_mm',l).to_f if l<=0
          w=e.definition.get_attribute(aj::PART_DICT,'cut_width_mm',w).to_f if w<=0
          t=e.definition.get_attribute(aj::PART_DICT,'cut_thickness_mm',t).to_f if t<=0
        end
        if l<=0 || w<=0 || t<=0
          b=e.bounds rescue nil; next unless b
          dims=[b.width.to_mm.abs,b.height.to_mm.abs,b.depth.to_mm.abs].sort.reverse
          l=dims[0] if l<=0; w=dims[1] if w<=0; t=dims[2] if t<=0
        end
        next if l<=0 || w<=0 || t<=0
        nest=(e.get_attribute(aj::PART_DICT,'nestable',nil) rescue nil)
        nest=(e.definition.get_attribute(aj::PART_DICT,'nestable',nil) rescue nil) if nest.nil? && e.is_a?(Sketchup::ComponentInstance)
        nest=!(role.start_with?('Hardware') || role=='HardwareRail') if nest.nil?
        edge_raw=(e.get_attribute(aj::PART_DICT,'edge_json','{}').to_s rescue '{}'); begin edge=JSON.parse(edge_raw); rescue; edge={}; end
        material=entity_material_name(e); logical=(e.get_attribute(aj::PART_DICT,'material','').to_s rescue ''); logical=definition.get_attribute(aj::DICT,'material','').to_s if logical.empty?; logical=material if logical.empty?
        decor=(e.get_attribute(aj::PART_DICT,'decor','').to_s rescue '')
        rows << {'code'=>(code.empty? ? "WD-PART-#{rows.length+1}" : code),'name'=>(name.empty? ? role : name),'role'=>role,'role_sq'=>(aj.part_role_sq(role) rescue role),'length'=>l.round(3),'width'=>w.round(3),'thickness'=>t.round(3),'quantity'=>1,'material'=>logical,'decor'=>decor,'sketchup_material'=>material,'sketchup_color'=>'#D0D5DB','sketchup_texture'=>'','grain'=>(e.get_attribute(aj::PART_DICT,'grain','auto').to_s rescue 'auto'),'edge'=>edge,'category'=>'Garderoba PRO','notes'=>'Komponent real Garderoba PRO — Optimizer direct bridge','ops'=>[],'nestable'=>!!nest,'wardrobe_pro'=>true,'wardrobe_component_part'=>true,'source'=>'wardrobe_pro'}
        seen[code]=true unless code.empty?
      end
      rows
    rescue => e
      puts("Garderoba PRO generated component rows warning: #{e.message}")
      []
    end

    def wardrobe_production_snapshot(definition)
      rows=[]
      skip_roles=%w[ApplianceVolume GolaAssembly HingeCup HingePlate]
      begin
        role_profile_raw=definition.get_attribute(aj::DICT,'role_materials_json','{}').to_s
        role_profile=JSON.parse(role_profile_raw)
        role_profile={} unless role_profile.is_a?(Hash)
      rescue
        role_profile={}
      end
      aj.part_entities_recursive(definition.entities).each do |e|
        next unless e && e.valid?
        role=e.get_attribute(aj::PART_DICT,'role','').to_s rescue ''
        next if role.empty? || skip_roles.include?(role)
        technical=e.get_attribute(aj::PART_DICT,'technical_placeholder',false) rescue false
        next if technical
        code=e.get_attribute(aj::PART_DICT,'code','').to_s rescue ''
        name=e.get_attribute(aj::PART_DICT,'name',(e.respond_to?(:name) ? e.name.to_s : '')).to_s rescue ''
        l=e.get_attribute(aj::PART_DICT,'cut_length_mm',0).to_f rescue 0.0
        w=e.get_attribute(aj::PART_DICT,'cut_width_mm',0).to_f rescue 0.0
        t=e.get_attribute(aj::PART_DICT,'cut_thickness_mm',0).to_f rescue 0.0
        if l<=0 || w<=0 || t<=0
          b=e.bounds rescue nil
          next unless b
          dims=[b.width.to_mm.abs,b.height.to_mm.abs,b.depth.to_mm.abs].sort.reverse
          l=dims[0] if l<=0; w=dims[1] if w<=0; t=dims[2] if t<=0
        end
        next if l<=0 || w<=0 || t<=0
        nestable=e.get_attribute(aj::PART_DICT,'nestable',nil) rescue nil
        nestable = !(role.start_with?('Hardware') || role=='HardwareRail') if nestable.nil?
        edge_raw=e.get_attribute(aj::PART_DICT,'edge_json','{}').to_s rescue '{}'
        begin edge=JSON.parse(edge_raw); rescue; edge={}; end
        visual_name=entity_material_name(e)
        visual_color=''
        visual_texture=''
        begin
          mat=e.material rescue nil
          if !mat && e.is_a?(Sketchup::Group)
            mat=e.entities.grep(Sketchup::Face).map{|f|f.material}.compact.first rescue nil
          elsif !mat && e.is_a?(Sketchup::ComponentInstance)
            mat=e.definition.entities.grep(Sketchup::Face).map{|f|f.material}.compact.first rescue nil
          end
          visual_color=aj.material_hex(mat).to_s if mat && aj.respond_to?(:material_hex)
          visual_texture=(mat.texture.filename.to_s rescue '') if mat && mat.respond_to?(:texture) && mat.texture
        rescue
        end
        kind = if role=='Front' || role=='Drawer'
          'front'
        elsif role=='Back'
          'back'
        elsif role=='FillerPanel'
          'filler'
        else
          'body'
        end
        rp=role_profile[kind].is_a?(Hash) ? role_profile[kind] : {}
        # Per-part material wins. This lets internal drawer fronts use a material
        # selected in Garderoba PRO even when the wardrobe has a global front profile.
        logical_material=(e.get_attribute(aj::PART_DICT,'material','').to_s rescue '')
        logical_material=rp['material'].to_s if logical_material.empty?
        logical_material=definition.get_attribute(aj::DICT,'material','').to_s if logical_material.empty? && kind=='body'
        logical_material=visual_name if logical_material.empty?
        logical_decor=rp['decor'].to_s
        logical_decor=(e.get_attribute(aj::PART_DICT,'decor','').to_s rescue '') if logical_decor.empty?
        rows << {
          'code'=>(code.empty? ? "WARDROBE-#{role}-#{rows.length+1}" : code),
          'name'=>(name.empty? ? role : name), 'role'=>role, 'role_sq'=>(aj.part_role_sq(role) rescue role),
          'length'=>l.round(3),'width'=>w.round(3),'thickness'=>t.round(3),'quantity'=>1,
          'material'=>logical_material,'decor'=>logical_decor,
          'sketchup_material'=>visual_name,'sketchup_color'=>(visual_color.empty? ? '#D0D5DB' : visual_color),'sketchup_texture'=>visual_texture,
          'grain'=>(e.get_attribute(aj::PART_DICT,'grain','auto').to_s rescue 'auto'),'edge'=>edge,
          'category'=>'Garderoba PRO','notes'=>'Gjeneruar/lexuar LIVE nga Garderoba PRO Industrial V5.5',
          'ops'=>[],'nestable'=>!!nestable,'wardrobe_pro'=>true,'wardrobe_live'=>true
        }
      end
      rows
    rescue
      []
    end

    def persist_wardrobe_production!(definition)
      rows=wardrobe_production_snapshot(definition)
      definition.set_attribute(aj::DICT,'wardrobe_parts_json',JSON.generate(rows))
      definition.set_attribute(aj::DICT,'wardrobe_parts_count',rows.length)
      definition.set_attribute(aj::DICT,'part_count',rows.length)
      definition.set_attribute(aj::DICT,'aj_component',true)
      definition.set_attribute(aj::DICT,'wardrobe_pro_component',true)
      definition.set_attribute(aj::DICT,'wardrobe_production_ready',true)
      definition.set_attribute(aj::DICT,'wardrobe_production_version',VERSION)
      definition.set_attribute(aj::DICT,'wardrobe_optimizer_sync_at',Time.now.to_i)
      rows
    end

    # v5.1.0 — Garderoba PRO -> Cut List/Nesting hard sync.
    # The production dialog keeps its own cut-list state, therefore merely changing
    # SketchUp geometry is not enough. Push a fresh cut list immediately after APPLY.
    def sync_production_ui!
      begin
        aj.refresh_ui if aj.respond_to?(:refresh_ui)
      rescue
      end
      begin
        if aj.respond_to?(:cut_list_data) && aj.respond_to?(:execute_js)
          aj.execute_js('window.AJ.receiveCutList', aj.cut_list_data)
        end
      rescue => e
        puts("Garderoba PRO production UI sync warning: #{e.message}")
      end
      true
    end

    def build_new_carcass(definition, outer, profile={}, door_type="hinged", door_options={})
      w=[[outer['w'].to_f,400.0].max,6000.0].min; h=[[outer['h'].to_f,700.0].max,4000.0].min; d=[[outer['d'].to_f,300.0].max,1200.0].min
      t=[[outer['panel'].to_f,8.0].max,40.0].min
      p=normalize_material_profile(profile)
      body0=aj.material_for(Sketchup.active_model,'WARDROBE_BODY','#E6E8EB'); front0=aj.material_for(Sketchup.active_model,'WARDROBE_FRONT','#F2F0EB')
      body=material_for_profile(p,'body',body0); front=material_for_profile(p,'front',front0)
      ml=material_for_profile(p,'side_left',body); mr=material_for_profile(p,'side_right',body); mb=material_for_profile(p,'bottom',body); mt=material_for_profile(p,'top',body); mk=material_for_profile(p,'back',body)
      add_panel(definition.entities,0,0,0,t,d,h,ml,'SideLeft','WD2-BODY-L','Anësore majtas',{'material'=>material_name_for_profile(p,'side_left')})
      add_panel(definition.entities,w-t,0,0,t,d,h,mr,'SideRight','WD2-BODY-R','Anësore djathtas',{'material'=>material_name_for_profile(p,'side_right')})
      add_panel(definition.entities,t,0,0,w-2*t,d,t,mb,'Bottom','WD2-BODY-B','Fundi',{'material'=>material_name_for_profile(p,'bottom')})
      add_panel(definition.entities,t,0,h-t,w-2*t,d,t,mt,'Top','WD2-BODY-T','Tavani',{'material'=>material_name_for_profile(p,'top')})
      back=[[outer.fetch('back',8.0).to_f,3.0].max,18.0].min
      add_panel(definition.entities,t,d-back,t,w-2*t,back,h-2*t,mk,'Back','WD2-BACK','Shpina HDF',{'material'=>p['back'].to_s,'back_thickness_mm'=>back})
      gaps=door_options['gaps'].is_a?(Hash) ? door_options['gaps'] : {}
      side_gap=[[gaps.fetch('side',3).to_f,0.0].max,30.0].min
      center_gap=[[gaps.fetch('center',4).to_f,0.0].max,30.0].min
      top_gap=[[gaps.fetch('top',3).to_f,0.0].max,30.0].min
      bottom_gap=[[gaps.fetch('bottom',3).to_f,0.0].max,30.0].min
      door_count=[[door_options.fetch('count',2).to_i,2].max,6].min
      door_count=2 if door_type=='sliding'
      front_t=18.0; open_w=w-2*side_gap-center_gap*(door_count-1); open_h=h-top_gap-bottom_gap
      raise 'Gap-et e dyerve lënë hapje të pavlefshme.' if open_w<=0 || open_h<=100
      case door_type
      when 'hinged'
        dw=open_w/door_count.to_f
        door_count.times do |i|
          x=side_gap+i*(dw+center_gap)
          add_panel(definition.entities,x,-front_t,bottom_gap,dw,front_t,open_h,front,'Front',"WD2-FRONT-#{i+1}","Derë me bagllama #{i+1}",{'door_type'=>'hinged','door_index'=>i+1,'gap_left_mm'=>(i==0 ? side_gap : center_gap),'gap_right_mm'=>(i==door_count-1 ? side_gap : center_gap),'gap_top_mm'=>top_gap,'gap_bottom_mm'=>bottom_gap,'opening_side'=>(i.even? ? 'left':'right'),'material'=>p['front'].to_s})
        end
      when 'sliding'
        # Two independently selectable sliding leaves on two depth tracks, with visible top/bottom tracks.
        rail=12.0; leaf_w=(w-2*side_gap+center_gap)/2.0; leaf_h=open_h
        track_mat=aj.material_for(Sketchup.active_model,'WARDROBE_SLIDING_TRACK','#777F8A')
        add_panel(definition.entities,0,-front_t-rail,h-t-rail,w,front_t+rail,rail,track_mat,'HardwareRail','WD2-SLIDE-RAIL-T','Shina e sipërme rrëshqitëse',{'nestable'=>false,'door_system'=>'sliding'})
        add_panel(definition.entities,0,-front_t-rail,0,w,front_t+rail,rail,track_mat,'HardwareRail','WD2-SLIDE-RAIL-B','Shina e poshtme rrëshqitëse',{'nestable'=>false,'door_system'=>'sliding'})
        add_panel(definition.entities,side_gap,-front_t,bottom_gap,leaf_w,front_t,leaf_h,front,'Front','WD2-SLIDE-DOOR-1','Derë rrëshqitëse përpara',{'door_type'=>'sliding','door_index'=>1,'track'=>1,'overlap_mm'=>center_gap,'material'=>p['front'].to_s})
        add_panel(definition.entities,side_gap+leaf_w-center_gap,-front_t-rail,bottom_gap,leaf_w,front_t,leaf_h,front,'Front','WD2-SLIDE-DOOR-2','Derë rrëshqitëse prapa',{'door_type'=>'sliding','door_index'=>2,'track'=>2,'overlap_mm'=>center_gap,'material'=>p['front'].to_s})
      when 'glass'
        # Aluminium-look frame rails/stiles and a glass infill panel for each leaf.
        frame=aj.material_for(Sketchup.active_model,'WARDROBE_ALUMINIUM','#101114')
        glass=aj.material_for(Sketchup.active_model,'WARDROBE_GLASS','#303238')
        begin; glass.alpha=0.38 if glass.respond_to?(:alpha=); rescue; end
        dw=open_w/door_count.to_f; frame_w=50.0; frame_t=22.0
        raise 'Frontet me xham janë shumë të ngushta për kornizën 25 mm. Zvogëlo numrin e dyerve ose rrit gjerësinë.' if dw <= (2*frame_w+5)
        raise 'Lartësia e hapjes është shumë e vogël për kornizën e xhamit.' if open_h <= (2*frame_w+20)
        door_count.times do |i|
          x=side_gap+i*(dw+center_gap); z=bottom_gap; y=-frame_t
          add_panel(definition.entities,x,y,z,frame_w,frame_t,open_h,frame,'DoorFrame','WD2-GLASS-L-#{i+1}',"Kornizë alumini majtas #{i+1}",{'door_type'=>'glass_frame','door_index'=>i+1,'nestable'=>true,'frame_color'=>'black','frame_width_mm'=>50,'corner_bevel_degrees'=>45})
          add_panel(definition.entities,x+dw-frame_w,y,z,frame_w,frame_t,open_h,frame,'DoorFrame',"WD2-GLASS-R-#{i+1}","Kornizë alumini djathtas #{i+1}",{'door_type'=>'glass_frame','door_index'=>i+1,'nestable'=>true,'frame_color'=>'black','frame_width_mm'=>50,'corner_bevel_degrees'=>45})
          add_panel(definition.entities,x+frame_w,y,z,dw-2*frame_w,frame_t,frame_w,frame,'DoorFrame',"WD2-GLASS-T-#{i+1}","Kornizë alumini sipër #{i+1}",{'door_type'=>'glass_frame','door_index'=>i+1,'frame_color'=>'black','frame_width_mm'=>50,'corner_bevel_degrees'=>45})
          add_panel(definition.entities,x+frame_w,y,z+open_h-frame_w,dw-2*frame_w,frame_t,frame_w,frame,'DoorFrame',"WD2-GLASS-B-#{i+1}","Kornizë alumini poshtë #{i+1}",{'door_type'=>'glass_frame','door_index'=>i+1,'frame_color'=>'black','frame_width_mm'=>50,'corner_bevel_degrees'=>45})
          add_panel(definition.entities,x+frame_w,y+frame_t/2,z+frame_w,dw-2*frame_w,3.0,open_h-2*frame_w,glass,'GlassPane',"WD2-GLASS-PANE-#{i+1}","Mbushje xhami #{i+1}",{'door_type'=>'glass','door_index'=>i+1,'nestable'=>false,'material'=>'WARDROBE_GLASS','smoked_glass_opacity_percent'=>38})
        end
      when 'none'
        # Intentionally no door/front geometry.
      end
      definition.set_attribute(aj::DICT,'width_mm',w);definition.set_attribute(aj::DICT,'height_mm',h);definition.set_attribute(aj::DICT,'depth_mm',d);definition.set_attribute(aj::DICT,'panel_thickness_mm',t);definition.set_attribute(GEN_DICT,'back_thickness_mm',back)
      definition.set_attribute(GEN_DICT,'door_system',door_type);definition.set_attribute(GEN_DICT,'door_gap_side_mm',side_gap);definition.set_attribute(GEN_DICT,'door_gap_center_mm',center_gap);definition.set_attribute(GEN_DICT,'door_gap_top_mm',top_gap);definition.set_attribute(GEN_DICT,'door_gap_bottom_mm',bottom_gap)
      [w,h,d,t]
    end

    def add_new_feet!(definition, outer, settings={}, profile={})
      w=definition.get_attribute(aj::DICT,'width_mm',outer['w'].to_f).to_f
      d=definition.get_attribute(aj::DICT,'depth_mm',outer['d'].to_f).to_f
      h=[[settings.fetch('foot_height',100).to_f,20.0].max,250.0].min
      diameter=[[settings.fetch('foot_diameter',50).to_f,25.0].max,100.0].min
      inset=[[settings.fetch('foot_inset',70).to_f,30.0].max,250.0].min
      count=[4,6,8].include?(settings.fetch('foot_count',4).to_i) ? settings.fetch('foot_count',4).to_i : 4
      inset=[inset,diameter].max
      raise 'Këmbët nuk mund të vendosen: korpusi është tepër i vogël.' if w < 2*inset+diameter || d < 2*inset+diameter
      mat=aj.material_for(Sketchup.active_model,'WARDROBE_ADJUSTABLE_FOOT','#35383D')
      points=[[inset,inset],[w-inset-diameter,inset],[inset,d-inset-diameter],[w-inset-diameter,d-inset-diameter]]
      if count>=6
        points << [(w-diameter)/2.0,inset] << [(w-diameter)/2.0,d-inset-diameter]
      end
      if count>=8
        points << [inset,(d-diameter)/2.0] << [w-inset-diameter,(d-diameter)/2.0]
      end
      points.each_with_index do |(x,y),i|
        group=definition.entities.add_group
        group.name="Këmbë e rregullueshme #{i+1} — #{h.round} mm"
        circle=group.entities.add_circle(Geom::Point3d.new(x.mm,y.mm,-h.mm),Geom::Vector3d.new(0,0,1),(diameter/2.0).mm,20)
        face=group.entities.add_face(circle)
        raise "Nuk u krijua gjeometria e këmbës #{i+1}." unless face
        face.material=mat;face.back_material=mat
        face.pushpull(h.mm)
        metadata=attrs("WD2-FOOT-#{i+1}","Këmbë e rregullueshme #{i+1}",'HardwareFoot',h,diameter,diameter,{'nestable'=>false,'adjustable'=>true,'foot_height_mm'=>h,'foot_diameter_mm'=>diameter,'source'=>'wardrobe_pro'})
        inst=promote_group_to_part_component(group,"WD2-FOOT-#{i+1}",group.name,'HardwareFoot',metadata)
        inst.set_attribute(GEN_DICT,'wardrobe_foot',true) if inst && inst.respond_to?(:set_attribute)
      end
      definition.set_attribute(GEN_DICT,'feet_enabled',true)
      definition.set_attribute(GEN_DICT,'feet_height_mm',h)
      definition.set_attribute(GEN_DICT,'feet_diameter_mm',diameter)
      definition.set_attribute(GEN_DICT,'feet_count',count)
      count
    end

    # Optional removable front plinth; feet remain independently generated and editable.
    def add_new_plinth!(definition, outer, settings={}, profile={})
      return false unless settings['plinth']
      w=definition.get_attribute(aj::DICT,'width_mm',outer['w'].to_f).to_f
      h=[[settings.fetch('plinth_height',100).to_f,40.0].max,250.0].min
      depth=18.0
      mat=material_for_profile(normalize_material_profile(profile),'body',aj.material_for(Sketchup.active_model,'WARDROBE_BODY','#E6E8EB'))
      add_panel(definition.entities,0,-depth,-h,w,depth,h,mat,'Plinth','WD2-PLINTH-FRONT','Coklla e përparme',{'plinth_height_mm'=>h,'plinth_depth_mm'=>depth,'nestable'=>true,'source'=>'wardrobe_pro'})
      definition.set_attribute(GEN_DICT,'plinth_enabled',true)
      definition.set_attribute(GEN_DICT,'plinth_height_mm',h)
      true
    end

    def add_new_filler_panels!(definition, outer, fillers, profile={})
      w=outer['w'].to_f; h=outer['h'].to_f; d=outer['d'].to_f
      vals={}
      %w[left right top].each do |key|
        val=fillers.fetch(key,0).to_f
        raise "Lajsne #{key}: dimension duhet të jetë numër pozitiv" unless val.finite? && val>=0
        vals[key]=val
      end
      lh=[fillers.fetch('left_height',h).to_f,1.0].max
      ld=[fillers.fetch('left_depth',d).to_f,1.0].max
      rh=[fillers.fetch('right_height',h).to_f,1.0].max
      rd=[fillers.fetch('right_depth',d).to_f,1.0].max
      tw=fillers.fetch('top_width',0).to_f; tw=w if tw<=0; tw=[tw,1.0].max
      td=[fillers.fetch('top_depth',d).to_f,1.0].max
      li=[[fillers.fetch('left_inset',0).to_f,0.0].max,[ld-10,1200.0].min].min
      ri=[[fillers.fetch('right_inset',0).to_f,0.0].max,[rd-10,1200.0].min].min
      ti=[[fillers.fetch('top_inset',0).to_f,0.0].max,[td-10,1200.0].min].min
      mat=material_for_profile(normalize_material_profile(profile),'body',aj.material_for(Sketchup.active_model,'WARDROBE_BODY','#E6E8EB'))
      position=fillers.fetch('position','outside').to_s
      position='outside' unless %w[outside inside flush_carcass flush_fronts].include?(position)
      internal_fillers=%w[inside flush_carcass flush_fronts].include?(position)
      flush_fronts=(position=='flush_fronts')
      position_geometry=internal_fillers ? 'inside' : 'outside'
      front_depth=flush_fronts ? [[outer.fetch('front_setback_mm',0).to_f,0.0].max, d].min : 0.0
      left_x=internal_fillers ? 0.0 : -vals['left']
      right_x=internal_fillers ? w-vals['right'] : w
      top_z=internal_fillers ? h-vals['top'] : h
      top_w=internal_fillers ? [w-vals['left']-vals['right'],100.0].max : tw
      top_x=internal_fillers ? vals['left'] : (w-tw)/2.0
      add_panel(definition.entities,left_x,li,0,vals['left'],ld-li,lh,mat,'Filler','WD2-FILLER-L','Lajsne majtas',{'filler_width_mm'=>vals['left'],'filler_height_mm'=>lh,'filler_depth_mm'=>ld,'filler_position'=>position,'flush_mode'=>position,'front_depth_offset_mm'=>front_depth}) if vals['left']>0
      add_panel(definition.entities,right_x,ri,0,vals['right'],rd-ri,rh,mat,'Filler','WD2-FILLER-R','Lajsne djathtas',{'filler_width_mm'=>vals['right'],'filler_height_mm'=>rh,'filler_depth_mm'=>rd,'filler_position'=>position,'flush_mode'=>position,'front_depth_offset_mm'=>front_depth}) if vals['right']>0
      add_panel(definition.entities,top_x,ti,top_z,top_w,td-ti,vals['top'],mat,'Filler','WD2-FILLER-T','Lajsne sipër',{'filler_width_mm'=>top_w,'filler_height_mm'=>vals['top'],'filler_depth_mm'=>td,'filler_position'=>position,'flush_mode'=>position,'front_depth_offset_mm'=>front_depth}) if vals['top']>0
      total_w=w+(!internal_fillers ? vals['left']+vals['right'] : 0.0)
      total_h=h+(!internal_fillers ? vals['top'] : 0.0)
      definition.set_attribute(GEN_DICT,'overall_width_mm',total_w)
      definition.set_attribute(GEN_DICT,'overall_height_mm',total_h)
      definition.set_attribute(GEN_DICT,'filler_position',position)
      definition.set_attribute(GEN_DICT,'new_wizard_fillers_json',JSON.generate(vals.merge('position'=>position,'left_height'=>lh,'left_depth'=>ld,'right_height'=>rh,'right_depth'=>rd,'top_width'=>top_w,'top_depth'=>td,'left_inset'=>li,'right_inset'=>ri,'top_inset'=>ti,'overall_width_mm'=>total_w,'overall_height_mm'=>total_h)))
    end

    def save_material_profile(req)
      inst=find_target(req['target_pid']||@target_pid)
      raise 'Selekto garderobën/dollapin para ruajtjes së materialeve.' unless inst && inst.valid?
      raise 'Komponenti i zgjedhur nuk njihet si garderobë/dollap.' unless wardrobe_definition?(inst.definition)
      profile=normalize_material_profile(req['material_profile'])
      model=Sketchup.active_model
      model.start_operation('Garderoba PRO — Materialet',true)
      inst.make_unique if inst.definition.instances.length>1 && inst.respond_to?(:make_unique)
      make_nested_unique!(inst.definition.entities)
      changed=apply_material_profile_to_parts!(inst.definition,profile)
      inst.definition.set_attribute(GEN_DICT,'material_profile_json',JSON.generate(profile))
      bom=persist_wardrobe_production!(inst.definition)
      model.commit_operation
      @target_pid=persistent_id(inst)
      sync_production_ui!
      model.active_view.invalidate
      {'ok'=>true,'message'=>"Profili i materialeve u ruajt për këtë dollap. U aplikuan #{changed} pjesë. Cut List/Optimizer: #{bom.length} pjesë.",'target_pid'=>@target_pid,'target_name'=>inst.definition.name.to_s}
    rescue => e
      Sketchup.active_model.abort_operation rescue nil
      raise e
    end

    def create_new(req)
      outer=req['outer'].is_a?(Hash) ? req['outer'] : {}
      model=Sketchup.active_model;model.start_operation('Garderoba PRO Industrial — Krijo',true)
      definition=model.definitions.add("AJ Garderoba Industrial #{Time.now.strftime('%H%M%S')}")
      definition.set_attribute(aj::DICT,'aj_component',true);definition.set_attribute(aj::DICT,'source','wardrobe_designer');definition.set_attribute(aj::DICT,'code',"WD2-#{Time.now.to_i}");definition.set_attribute(aj::DICT,'name','Garderobë Industrial PRO');definition.set_attribute(aj::DICT,'category','Dollapa dhome gjumi — Garderoba PRO');definition.set_attribute(aj::DICT,'cabinet_type','Garderobë parametrike')
      settings=req['settings'].is_a?(Hash) ? req['settings'] : {}
      profile=normalize_material_profile(settings['material_profile'])
      door_type=settings.fetch('door_type','hinged').to_s
      raise 'Lloji i derës nuk njihet.' unless %w[hinged none sliding glass].include?(door_type)
      build_new_carcass(definition,outer,profile,door_type,{'count'=>settings['door_count'],'gaps'=>settings['door_gaps']})
      add_new_feet!(definition,outer,settings,profile) if settings['feet']
      add_new_plinth!(definition,outer,settings,profile) if settings['plinth']
      fillers=settings['fillers'].is_a?(Hash) ? settings['fillers'] : {}
      add_new_filler_panels!(definition,outer,fillers,profile)

      # Build the usable envelope from the carcass dimensions, not the definition bounds.
      # Definition bounds include protruding fronts and filler panels; using them here shifts CAD zones.
      actual_w=definition.get_attribute(aj::DICT,'width_mm',outer['w'].to_f).to_f
      actual_h=definition.get_attribute(aj::DICT,'height_mm',outer['h'].to_f).to_f
      actual_d=definition.get_attribute(aj::DICT,'depth_mm',outer['d'].to_f).to_f
      actual_t=definition.get_attribute(aj::DICT,'panel_thickness_mm',outer['panel'].to_f).to_f
      back_t=definition.get_attribute(GEN_DICT,'back_thickness_mm',8.0).to_f
      filler_cfg=settings['fillers'].is_a?(Hash) ? settings['fillers'] : {}
      internal_fillers=filler_cfg['position'].to_s=='inside'
      inner_left=internal_fillers ? [filler_cfg['left'].to_f,0.0].max : 0.0
      inner_right=internal_fillers ? [filler_cfg['right'].to_f,0.0].max : 0.0
      inner_top=internal_fillers ? [filler_cfg['top'].to_f,0.0].max : 0.0
      env_left=actual_t+inner_left; env_right=actual_w-actual_t-inner_right
      env_bottom=actual_t; env_top=actual_h-actual_t-inner_top
      env={'left'=>env_left,'right'=>env_right,'bottom'=>env_bottom,'top'=>env_top,'front'=>0.0,'back'=>actual_d-back_t,'width'=>[env_right-env_left,80.0].max,'height'=>[env_top-env_bottom,80.0].max,'depth'=>actual_d-back_t,'panel'=>actual_t,'outer'=>{'min_x'=>0.0,'max_x'=>actual_w,'min_y'=>0.0,'max_y'=>actual_d,'min_z'=>0.0,'max_z'=>actual_h}}
      elements=normalize_elements(req,env)
      zones=normalize_zones(req,env); erased_fronts=0
      temp=model.active_entities.add_instance(definition,Geom::Transformation.new)
      if settings['manage_doors'] && elements.any?{|e|e['type']=='door'}
        erased_fronts=erase_original_fronts!(definition)
      end
      result=generate_layout(definition,env,elements,settings);apply_material_profile_to_parts!(definition,profile);definition.set_attribute(GEN_DICT,'last_layout_json',JSON.generate({'elements'=>elements,'zones'=>zones,'settings'=>settings,'envelope'=>env}));definition.set_attribute(GEN_DICT,'new_wardrobe_settings_json',JSON.generate(settings));definition.set_attribute(GEN_DICT,'material_profile_json',JSON.generate(profile));definition.set_attribute(GEN_DICT,'wardrobe_editor_enabled',true);definition.set_attribute(GEN_DICT,'managed_doors',settings['manage_doors'] ? true : false);definition.set_attribute(GEN_DICT,'erased_original_fronts',erased_fronts)
      bom=persist_wardrobe_production!(definition)
      model.selection.clear;model.selection.add(temp);model.commit_operation;@target_pid=persistent_id(temp);sync_production_ui!;model.active_view.zoom(temp) rescue nil
      {'ok'=>true,'message'=>"Garderoba e re u krijua: #{result['dividers']} ndarje, #{result['shelves']} rafte, #{result['drawers']} sirtarë. Prodhim/Cut List: #{bom.length} pjesë.",'target_pid'=>@target_pid,'target_name'=>definition.name.to_s}
    rescue => e
      Sketchup.active_model.abort_operation rescue nil
      raise e
    end

    def apply_layout(req)
      inst=find_target(req['target_pid']||@target_pid)
      # CAD may be a brand-new wardrobe draft. Do not block Apply by demanding a selection.
      return create_new(req) unless inst && inst.valid?
      raise 'Komponenti i zgjedhur nuk njihet si garderobë/dollap.' unless wardrobe_definition?(inst.definition)
      model=Sketchup.active_model;model.start_operation('Garderoba PRO Industrial — Apliko',true)
      inst.make_unique if inst.definition.instances.length>1 && inst.respond_to?(:make_unique)
      make_nested_unique!(inst.definition.entities)
      scan=scan_wardrobe(inst,keep_refs:true);env=scan['envelope'];elements=normalize_elements(req,env);settings=req['settings'].is_a?(Hash) ? req['settings'] : {};profile=normalize_material_profile(settings['material_profile'])
      remove_generated(inst.definition)
      cleanup_unused_wardrobe_definitions!
      removed=erase_original_editable_layout!(inst.definition)
      erased_fronts=0
      if settings['manage_doors'] && elements.any?{|e|e['type']=='door'}
        erased_fronts=erase_original_fronts!(inst.definition)
      end
      result=generate_layout(inst.definition,env,elements,settings)
      material_changed=apply_material_profile_to_parts!(inst.definition,profile)
      zones=normalize_zones(req,env)
      saved={'elements'=>elements,'zones'=>zones,'settings'=>settings}
      inst.definition.set_attribute(GEN_DICT,'last_layout_json',JSON.generate(saved));inst.definition.set_attribute(GEN_DICT,'material_profile_json',JSON.generate(profile));inst.definition.set_attribute(GEN_DICT,'wardrobe_editor_enabled',true);inst.definition.set_attribute(GEN_DICT,'migration_removed_parts',removed);inst.definition.set_attribute(GEN_DICT,'managed_doors',settings['manage_doors'] ? true : false);inst.definition.set_attribute(GEN_DICT,'erased_original_fronts',erased_fronts)
      bom=persist_wardrobe_production!(inst.definition)
      model.commit_operation;@target_pid=persistent_id(inst);sync_production_ui!;model.active_view.invalidate
      {'ok'=>true,'message'=>"U aplikua: #{result['dividers']} ndarje, #{result['shelves']} rafte, #{result['drawers']} sirtarë, #{result['rods']} shufra. Dyer të vjetra të zëvendësuara: #{erased_fronts}. Prodhim/Cut List/Nesting: #{bom.length} pjesë-komponenta. U migruan #{removed} rafte/ndarje të vjetra. Materiale të aplikuara: #{material_changed} pjesë.",'target_pid'=>@target_pid,'target_name'=>inst.definition.name.to_s}
    rescue => e
      Sketchup.active_model.abort_operation rescue nil
      raise e
    end
  end
end
