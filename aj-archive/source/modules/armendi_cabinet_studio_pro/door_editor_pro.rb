# encoding: UTF-8
require 'sketchup.rb'
require 'json'

module ArmendiCabinetStudioPro
  module DoorEditorPro
    extend self

    VERSION = '5.6.75'.freeze
    DICT = 'AJ_DOOR_EDITOR_PRO'.freeze

    def aj; ::AJCabinetProductionSystem; end
    def pid(e); e.respond_to?(:persistent_id) ? e.persistent_id : e.entityID; rescue; nil; end

    def find_target(id=nil)
      m=Sketchup.active_model
      if id.to_i>0 && m.respond_to?(:find_entity_by_persistent_id)
        x=m.find_entity_by_persistent_id(id.to_i) rescue nil
        return x if x.is_a?(Sketchup::ComponentInstance) && x.valid?
      end
      x=ArmendiCabinetStudioPro.selected_cabinet rescue nil
      return x if x.is_a?(Sketchup::ComponentInstance) && x.valid?
      nil
    end

    def child_entities(e)
      e.is_a?(Sketchup::Group) ? e.entities : (e.is_a?(Sketchup::ComponentInstance) ? e.definition.entities : nil)
    end

    def box_in_root(e,tr)
      bb=e.bounds
      pts=[
        [bb.min.x,bb.min.y,bb.min.z],[bb.max.x,bb.min.y,bb.min.z],[bb.max.x,bb.max.y,bb.min.z],[bb.min.x,bb.max.y,bb.min.z],
        [bb.min.x,bb.min.y,bb.max.z],[bb.max.x,bb.min.y,bb.max.z],[bb.max.x,bb.max.y,bb.max.z],[bb.min.x,bb.max.y,bb.max.z]
      ].map{|a|Geom::Point3d.new(*a).transform(tr)}
      xs=pts.map{|p|p.x.to_mm};ys=pts.map{|p|p.y.to_mm};zs=pts.map{|p|p.z.to_mm}
      {'min_x'=>xs.min,'max_x'=>xs.max,'min_y'=>ys.min,'max_y'=>ys.max,'min_z'=>zs.min,'max_z'=>zs.max,
       'dx'=>(xs.max-xs.min).abs,'dy'=>(ys.max-ys.min).abs,'dz'=>(zs.max-zs.min).abs}
    end

    def collect_fronts(entities,tr=Geom::Transformation.new,depth=0,out=[])
      entities.to_a.each do |e|
        next unless (e.valid? rescue false)
        next unless e.is_a?(Sketchup::Group)||e.is_a?(Sketchup::ComponentInstance)
        role=(e.get_attribute(aj::PART_DICT,'role','').to_s rescue '')
        generated=(e.get_attribute(DICT,'generated',false) rescue false)
        kids=child_entities(e)
        if role=='Front' && !generated
          code=(e.get_attribute(aj::PART_DICT,'code','').to_s rescue '')
          code="FRONT-PID-#{pid(e)}" if code.empty?
          name=(e.get_attribute(aj::PART_DICT,'name','').to_s rescue '')
          name=e.name.to_s if name.empty? && e.respond_to?(:name)
          out << {'entity'=>e,'entity_pid'=>pid(e),'key'=>code,'code'=>code,'name'=>(name.empty? ? 'Dera / Fronti' : name),'box'=>box_in_root(e,tr),'depth'=>depth}
        end
        if kids
          nested=kids.to_a.any?{|x|x.is_a?(Sketchup::Group)||x.is_a?(Sketchup::ComponentInstance)}
          collect_fronts(kids,tr*e.transformation,depth+1,out) if nested
        end
      end
      out
    rescue
      out
    end

    def visual_material(entity)
      m=entity.material rescue nil
      kids=child_entities(entity)
      m ||= kids.grep(Sketchup::Face).map{|f|f.material||f.back_material}.compact.first rescue nil if kids
      m
    rescue
      nil
    end

    def payload(inst)
      rows=collect_fronts(inst.definition.entities).map do |r|
        b=r['box']; width=[b['dx'],b['dy']].max; thick=[b['dx'],b['dy']].min
        mat=visual_material(r['entity'])
        edge=JSON.parse(r['entity'].get_attribute(aj::PART_DICT,'edge_json','{}').to_s) rescue {}
        {'key'=>r['key'],'code'=>r['code'],'name'=>r['name'],'entity_pid'=>r['entity_pid'],'width'=>width.round(2),'height'=>b['dz'].round(2),'thickness'=>thick.round(2),
         'material'=>(mat ? mat.display_name.to_s : ''),'edge'=>edge,'hidden'=>(r['entity'].hidden? rescue false)}
      end
      cfg=JSON.parse(inst.definition.get_attribute(DICT,'configs_json','{}').to_s) rescue {}
      {'pid'=>pid(inst),'name'=>inst.definition.get_attribute(aj::DICT,'name',inst.definition.name).to_s,'code'=>inst.definition.get_attribute(aj::DICT,'code','').to_s,
       'fronts'=>rows,'configs'=>cfg,'enabled'=>enabled_definition?(inst.definition)}
    end

    def html_path
      File.join(__dir__,'aj_cabinet','ui','door_editor_pro.html')
    end

    def show(inst=nil)
      inst ||= find_target
      raise 'Selekto një korpus para hapjes së Editorit të Dyerve.' unless inst && inst.valid?
      @target_pid=pid(inst)
      if @dialog && @dialog.visible?
        @dialog.bring_to_front; push; return
      end
      @dialog=UI::HtmlDialog.new(dialog_title:'ARMENDI — Door Editor PRO Industrial',preferences_key:'ArmendiDoorEditorPro_v5662',scrollable:true,resizable:true,width:1120,height:760,min_width:900,min_height:620,style:UI::HtmlDialog::STYLE_DIALOG)
      @dialog.set_file(html_path)
      @dialog.add_action_callback('doorReady'){|_c,_|push}
      @dialog.add_action_callback('doorApply') do |_c,raw|
        begin
          result=apply(JSON.parse(raw.to_s)); @target_pid=result['pid']; result['bootstrap']=payload(find_target(@target_pid)); @dialog.execute_script("window.DoorPro.result(#{JSON.generate(result)})")
        rescue=>e; @dialog.execute_script("window.DoorPro.error(#{JSON.generate(e.message)})") rescue nil; end
      end
      @dialog.add_action_callback('doorApplyDrawer') do |_c,raw|
        begin
          result=apply_drawers(JSON.parse(raw.to_s)); @target_pid=result['pid']; result['bootstrap']=payload(find_target(@target_pid)); @dialog.execute_script("window.DoorPro.result(#{JSON.generate(result)})")
        rescue=>e; @dialog.execute_script("window.DoorPro.error(#{JSON.generate(e.message)})") rescue nil; end
      end
      @dialog.add_action_callback('doorDisableSource') do |_c,raw|
        begin
          result=disable_source(JSON.parse(raw.to_s)); @target_pid=result['pid']; result['bootstrap']=payload(find_target(@target_pid)); @dialog.execute_script("window.DoorPro.result(#{JSON.generate(result)})")
        rescue=>e; @dialog.execute_script("window.DoorPro.error(#{JSON.generate(e.message)})") rescue nil; end
      end
      @dialog.add_action_callback('doorReset') do |_c,_|
        begin
          result=reset(find_target(@target_pid)); result['bootstrap']=payload(find_target(@target_pid)); @dialog.execute_script("window.DoorPro.result(#{JSON.generate(result)})")
        rescue=>e; @dialog.execute_script("window.DoorPro.error(#{JSON.generate(e.message)})") rescue nil; end
      end
      @dialog.add_action_callback('doorMaterialFinder') do |_c,_|
        begin
          i=find_target(@target_pid); aj.open_material_finder_for_role(i,'front') if i
        rescue=>e; UI.messagebox("Material Finder nuk u hap.\n\n#{e.message}"); end
      end
      @dialog.add_action_callback('doorCreateLibraryFolder') do |_c,_|
        begin
          path=ArmendiCabinetStudioPro::UserComponentLibrary.create_folder
          @dialog.execute_script("window.DoorPro.libraryResult(#{JSON.generate(path ? "Folderi u krijua: #{path}" : 'Veprimi u anulua.')})") if @dialog
        rescue=>e; @dialog.execute_script("window.DoorPro.error(#{JSON.generate(e.message)})") rescue nil; end
      end
      @dialog.add_action_callback('doorSaveLibraryComponent') do |_c,_|
        begin
          i=find_target(@target_pid);path=ArmendiCabinetStudioPro::UserComponentLibrary.save_component(i)
          @dialog.execute_script("window.DoorPro.libraryResult(#{JSON.generate(path ? "Komponenti u ruajt: #{path}" : 'Ruajtja u anulua.')})") if @dialog
        rescue=>e; @dialog.execute_script("window.DoorPro.error(#{JSON.generate(e.message)})") rescue nil; end
      end
      @dialog.add_action_callback('doorOpenLibrary') do |_c,_|
        begin
          path=ArmendiCabinetStudioPro::UserComponentLibrary.open_root
          @dialog.execute_script("window.DoorPro.libraryResult(#{JSON.generate("Biblioteka: #{path}")})") if @dialog
        rescue=>e; @dialog.execute_script("window.DoorPro.error(#{JSON.generate(e.message)})") rescue nil; end
      end
      @dialog.show
    rescue=>e
      UI.messagebox("Door Editor PRO nuk u hap.\n\n#{e.message}")
    end

    def push
      i=find_target(@target_pid); return unless i && @dialog
      @dialog.execute_script("window.DoorPro.boot(#{JSON.generate(payload(i))})")
    rescue
      nil
    end

    def make_nested_unique!(entities,depth=0)
      return if depth>8
      entities.to_a.each do |e|
        next unless (e.valid? rescue false)
        if e.is_a?(Sketchup::ComponentInstance)
          e.make_unique if e.definition.instances.length>1 && e.respond_to?(:make_unique)
          make_nested_unique!(e.definition.entities,depth+1)
        elsif e.is_a?(Sketchup::Group)
          make_nested_unique!(e.entities,depth+1)
        end
      end
    rescue
      nil
    end

    def parse_sizes(raw,count,total,gap)
      vals=raw.to_s.split(/[,;\s]+/).map(&:to_f).select{|v|v>0}.first(count)
      available=[total-gap*(count-1),1.0].max
      return Array.new(count,available/count.to_f) unless vals.length==count
      sum=vals.sum
      raise "Dimensionet manuale (#{sum.round(1)} mm) + fugat nuk hyjnë në hapësirën #{total.round(1)} mm." if sum>available+0.5
      if sum<available-0.5
        vals[-1]+=available-sum
      end
      vals
    end

    def attrs_for(entity)
      h={}
      %w[code name role material decor grain edge_json].each{|k|h[k]=(entity.get_attribute(aj::PART_DICT,k,'') rescue '')}
      h
    end

    def source_snapshot(row)
      b=row['box']; a=attrs_for(row['entity']); mat=visual_material(row['entity'])
      {'key'=>row['key'],'code'=>row['code'],'name'=>row['name'],'box'=>b,'attrs'=>a,'material'=>(mat ? mat.display_name.to_s : '')}
    end

    def remove_generated_for(definition,key=nil)
      victims=aj.part_entities_recursive(definition.entities).select do |e|
        next false unless (e.get_attribute(DICT,'generated',false) rescue false)
        key.nil? || (e.get_attribute(DICT,'source_key','').to_s rescue '')==key.to_s
      end
      victims.each{|e|e.erase! if e.valid?};victims.length
    rescue
      0
    end

    def add_door_component(definition,coords,material,meta)
      x,y,z,dx,dy,dz=coords
      g=aj.add_poly_box(definition.entities,aj.box_vertices_mm(x,y,z,dx,dy,dz),material,meta)
      i=g.respond_to?(:to_component) ? g.to_component : g
      i.name=meta['name'].to_s if i.respond_to?(:name=)
      meta.each{|k,v|i.set_attribute(aj::PART_DICT,k.to_s,v) rescue nil}
      i.set_attribute(DICT,'generated',true);i.set_attribute(DICT,'source_key',meta['source_key'].to_s)
      if i.is_a?(Sketchup::ComponentInstance)
        i.definition.name="AJ Door PRO #{meta['code']}"
        meta.each{|k,v|i.definition.set_attribute(aj::PART_DICT,k.to_s,v) rescue nil}
        i.definition.set_attribute(DICT,'generated_definition',true)
      end
      i
    end

    def apply(req)
      inst=find_target(req['pid']||@target_pid);raise 'Korpusi nuk u gjet.' unless inst
      key=req['source_key'].to_s; raise 'Zgjidh derën/frontin që do të ndryshosh.' if key.empty?
      model=Sketchup.active_model; model.start_operation('Door Editor PRO — Apliko',true)
      inst.make_unique if inst.respond_to?(:make_unique)
      make_nested_unique!(inst.definition.entities)
      rows=collect_fronts(inst.definition.entities); row=rows.find{|r|r['key'].to_s==key}
      raise 'Fronti burim nuk u gjet në model.' unless row
      d=inst.definition
      snapshots=JSON.parse(d.get_attribute(DICT,'snapshots_json','{}').to_s) rescue {}
      snapshots[key] ||= source_snapshot(row)
      configs=JSON.parse(d.get_attribute(DICT,'configs_json','{}').to_s) rescue {}
      remove_generated_for(d,key)
      row['entity'].hidden=true rescue nil
      row['entity'].set_attribute(DICT,'hidden_source',true) rescue nil
      b=row['box']; width_axis=b['dx']>=b['dy'] ? 'x':'y'; thick_axis=width_axis=='x' ? 'y':'x'
      total_w=[b['dx'],b['dy']].max; total_h=b['dz']; original_t=[b['dx'],b['dy']].min
      count=[[req['count'].to_i,1].max,6].min; axis=req['axis'].to_s=='horizontal' ? 'horizontal':'vertical'; gap=[[req['gap'].to_f,0].max,20].min
      thickness=req['thickness'].to_f; thickness=original_t if thickness<=0
      target_w=req['total_width'].to_f; target_w=total_w if target_w<=0
      target_h=req['total_height'].to_f; target_h=total_h if target_h<=0
      raise 'Gjerësia/lartësia e frontit duhet të jetë pozitive.' if target_w<=0 || target_h<=0
      offset_w=req['offset_w'].to_f; offset_z=req['offset_z'].to_f
      primary_total=axis=='vertical' ? target_w : target_h
      sizes=parse_sizes(req['custom_sizes'],count,primary_total,gap)
      inset=[[req['inset'].to_f,0].max,100].min
      center_axis= thick_axis=='x' ? (b['min_x']+b['max_x'])/2.0 : (b['min_y']+b['max_y'])/2.0
      db=d.bounds; cab_center= thick_axis=='x' ? db.center.x.to_mm : db.center.y.to_mm
      inward=(cab_center>=center_axis ? 1.0 : -1.0)
      shift=inset*inward
      mat=visual_material(row['entity']) || aj.material_for(model,'AJ_DOOR_EDITOR_FRONT','#E6E2DC')
      src_attr=attrs_for(row['entity']); edge=src_attr['edge_json'].to_s.empty? ? JSON.generate({'front'=>'1 mm','back'=>'1 mm','left'=>'1 mm','right'=>'1 mm'}) : src_attr['edge_json'].to_s
      cursor=0.0; generated=[]
      sizes.each_with_index do |sz,i|
        if axis=='vertical'
          w=sz;h=target_h; offw=cursor;offh=0
        else
          w=target_w;h=sz; offw=0;offh=cursor
        end
        x=b['min_x'];y=b['min_y'];z=b['min_z']+offset_z+offh
        if width_axis=='x'
          x+=offset_w+offw; y += shift if thick_axis=='y'; dx=w;dy=thickness;dz=h
        else
          y+=offset_w+offw; x += shift if thick_axis=='x'; dx=thickness;dy=w;dz=h
        end
        open_mode=req['opening'].to_s
        opening=case open_mode
                when 'left' then 'left'
                when 'right' then 'right'
                when 'fixed' then 'fixed'
                else i.even? ? 'left':'right'
                end
        code="DE-#{key.gsub(/[^A-Za-z0-9]+/,'-')}-#{i+1}"
        meta={'code'=>code,'name'=>"Dera #{i+1} — #{row['name']}",'role'=>'Front','material'=>src_attr['material'].to_s,'decor'=>src_attr['decor'].to_s,'grain'=>src_attr['grain'].to_s,
              'edge_json'=>edge,'cut_length_mm'=>[w,h].max.round(3),'cut_width_mm'=>[w,h].min.round(3),'cut_thickness_mm'=>thickness.round(3),'nestable'=>true,'door_editor'=>true,
              'door_editor_version'=>VERSION,'source'=>'door_editor_pro','source_key'=>key,'opening_side'=>opening,'hinge_count'=>req['hinge_count'].to_i,'door_inset_mm'=>inset}
        generated << add_door_component(d,[x,y,z,dx,dy,dz],mat,meta)
        cursor+=sz+gap
      end
      configs[key]={'mode'=>'door','axis'=>axis,'count'=>count,'gap'=>gap,'custom_sizes'=>req['custom_sizes'].to_s,'inset'=>inset,'thickness'=>thickness,'total_width'=>target_w,'total_height'=>target_h,'offset_w'=>offset_w,'offset_z'=>offset_z,'opening'=>req['opening'].to_s,'hinge_count'=>req['hinge_count'].to_i}
      d.set_attribute(DICT,'snapshots_json',JSON.generate(snapshots));d.set_attribute(DICT,'configs_json',JSON.generate(configs));d.set_attribute(DICT,'enabled',true);d.set_attribute(DICT,'version',VERSION)
      model.selection.clear;model.selection.add(inst);model.commit_operation;model.active_view.invalidate
      aj.refresh_ui rescue nil
      {'ok'=>true,'pid'=>pid(inst),'message'=>"Door Editor: #{row['name']} u nda në #{generated.length} derë/fronte reale. Cut List/Optimizer sinkronizohet nga komponentat e reja."}
    rescue=>e
      Sketchup.active_model.abort_operation rescue nil;raise e
    end

    def role_material_info(definition, role='body')
      p=aj.role_material_profile_for_definition(definition) rescue {}
      h=p[role.to_s].is_a?(Hash) ? p[role.to_s] : {}
      {'material'=>h['material'].to_s,'decor'=>h['decor'].to_s,'thickness'=>h['thickness'].to_f}
    rescue
      {'material'=>'','decor'=>'','thickness'=>0.0}
    end

    def drawer_material(definition, role, fallback_hex='#F2F2F2')
      info=role_material_info(definition, role)
      info=role_material_info(definition,'body') if info['material'].to_s.empty?
      name=info['material'].to_s.empty? ? 'Iverpllak / Melamin' : info['material'].to_s
      decor=info['decor'].to_s.empty? ? 'Bardhë' : info['decor'].to_s
      [aj.material_for(Sketchup.active_model,"DOOR_DRAWER_#{name}_#{decor}",fallback_hex),name,decor,info['thickness'].to_f]
    end

    def apply_drawers(req)
      inst=find_target(req['pid']||@target_pid);raise 'Korpusi nuk u gjet.' unless inst
      key=req['source_key'].to_s;raise 'Zgjidh zonën/frontin ku do sirtarët.' if key.empty?
      m=Sketchup.active_model;m.start_operation('Door Editor PRO — Apliko sirtarë',true)
      inst.make_unique if inst.respond_to?(:make_unique);make_nested_unique!(inst.definition.entities)
      rows=collect_fronts(inst.definition.entities);row=rows.find{|r|r['key'].to_s==key};raise 'Fronti burim nuk u gjet.' unless row
      defn=inst.definition;snapshots=JSON.parse(defn.get_attribute(DICT,'snapshots_json','{}').to_s) rescue {};snapshots[key]||=source_snapshot(row)
      configs=JSON.parse(defn.get_attribute(DICT,'configs_json','{}').to_s) rescue {}
      remove_generated_for(defn,key);row['entity'].hidden=true rescue nil;row['entity'].set_attribute(DICT,'hidden_source',true) rescue nil
      b=row['box'];width_axis=b['dx']>=b['dy'] ? 'x':'y';thick_axis=width_axis=='x' ? 'y':'x';total_w=[b['dx'],b['dy']].max;total_h=b['dz'];front_t=[b['dx'],b['dy']].min
      count=[[req['count'].to_i,1].max,12].min;gap=[[req['gap'].to_f,0].max,20].min;fh=[(total_h-gap*(count-1))/count.to_f,40.0].max
      side_t=[[req['side_thickness'].to_f,6].max,30].min;back_t=[[req['back_thickness'].to_f,3].max,30].min;bottom_t=[[req['bottom_thickness'].to_f,3].max,25].min
      runner=[[req['runner_clearance'].to_f,0].max,[total_w/4.0,50].min].min;side_h=[[req['side_height'].to_f,50].max,500].min
      front_inset=[[req['front_inset'].to_f,0].max,100].min;box_inset=[[req['box_inset'].to_f,0].max,150].min
      cabb=defn.bounds;center_axis=thick_axis=='x' ? (b['min_x']+b['max_x'])/2.0 : (b['min_y']+b['max_y'])/2.0;cab_center=thick_axis=='x' ? cabb.center.x.to_mm : cabb.center.y.to_mm;inward=(cab_center>=center_axis ? 1.0 : -1.0)
      depth_extent=thick_axis=='x' ? cabb.width.to_mm.abs : cabb.depth.to_mm.abs
      box_d=req['box_depth'].to_f;box_d=[depth_extent-box_inset-35.0,120.0].max if box_d<=0;box_d=[[box_d,120].max,[depth_extent-box_inset-20.0,120.0].max].min
      front_mat=visual_material(row['entity'])||aj.material_for(m,'AJ_DRAWER_FRONT','#E6E2DC');src=attrs_for(row['entity']);front_material_name=src['material'].to_s;front_material_name=front_mat.display_name.to_s if front_material_name.empty? && front_mat.respond_to?(:display_name);edge=src['edge_json'].to_s.empty? ? JSON.generate({'front'=>'1 mm','back'=>'1 mm','left'=>'1 mm','right'=>'1 mm'}) : src['edge_json'].to_s
      side_mat,side_name,side_decor,_=drawer_material(defn,'body');back_mat,back_name,back_decor,_=drawer_material(defn,'body');bottom_mat,bottom_name,bottom_decor,_=drawer_material(defn,'body')
      generated=[];cursor=0.0;box_w=[total_w-2*runner,80.0].max
      count.times do |i|
        z=b['min_z']+cursor
        # front real
        if width_axis=='x'
          fx=b['min_x'];fy=b['min_y']+front_inset*inward;fcoords=[fx,fy,z,total_w,front_t,fh]
        else
          fx=b['min_x']+front_inset*inward;fy=b['min_y'];fcoords=[fx,fy,z,front_t,total_w,fh]
        end
        fcode="DE-DR-#{key.gsub(/[^A-Za-z0-9]+/,'-')}-F#{i+1}"
        fmeta={'code'=>fcode,'name'=>"Front sirtari #{i+1} — #{row['name']}",'role'=>'Drawer','material'=>front_material_name,'decor'=>src['decor'].to_s,'grain'=>src['grain'].to_s,'edge_json'=>edge,'cut_length_mm'=>[total_w,fh].max.round(3),'cut_width_mm'=>[total_w,fh].min.round(3),'cut_thickness_mm'=>front_t.round(3),'nestable'=>true,'source'=>'door_editor_drawer','source_key'=>key,'drawer_index'=>i+1,'door_editor'=>true}
        generated<<add_door_component(defn,fcoords,front_mat,fmeta)

        bh=[[side_h,fh-24].min,50].max;bz=z+front_t
        # box depth range in parent coords
        if thick_axis=='y'
          front_center=(b['min_y']+b['max_y'])/2.0
          if inward>0 then dep_min=front_center+front_t/2.0+box_inset else dep_min=front_center-front_t/2.0-box_inset-box_d end
          wmin=b['min_x']+runner
          parts=[
            ["L",'DrawerSide',[wmin,dep_min,bz,side_t,box_d,bh],side_mat,side_name,side_decor],
            ["R",'DrawerSide',[wmin+box_w-side_t,dep_min,bz,side_t,box_d,bh],side_mat,side_name,side_decor],
            ["B",'DrawerBack',[wmin,(inward>0 ? dep_min+box_d-back_t : dep_min),bz,box_w,back_t,bh],back_mat,back_name,back_decor],
            ["D",'DrawerBottom',[wmin,dep_min,bz,box_w,box_d,bottom_t],bottom_mat,bottom_name,bottom_decor]
          ]
        else
          front_center=(b['min_x']+b['max_x'])/2.0
          if inward>0 then dep_min=front_center+front_t/2.0+box_inset else dep_min=front_center-front_t/2.0-box_inset-box_d end
          wmin=b['min_y']+runner
          parts=[
            ["L",'DrawerSide',[dep_min,wmin,bz,box_d,side_t,bh],side_mat,side_name,side_decor],
            ["R",'DrawerSide',[dep_min,wmin+box_w-side_t,bz,box_d,side_t,bh],side_mat,side_name,side_decor],
            ["B",'DrawerBack',[(inward>0 ? dep_min+box_d-back_t : dep_min),wmin,bz,back_t,box_w,bh],back_mat,back_name,back_decor],
            ["D",'DrawerBottom',[dep_min,wmin,bz,box_d,box_w,bottom_t],bottom_mat,bottom_name,bottom_decor]
          ]
        end
        parts.each do |suffix,role,coords,mat,mname,mdecor|
          dx,dy,dz=coords[3],coords[4],coords[5];dims=[dx,dy,dz].map(&:to_f).sort.reverse
          code="DE-DR-#{key.gsub(/[^A-Za-z0-9]+/,'-')}-#{suffix}#{i+1}"
          meta={'code'=>code,'name'=>"#{role=='DrawerSide'?'Anësore':role=='DrawerBack'?'Prapa':'Fundi'} sirtari #{i+1}",'role'=>role,'material'=>mname,'decor'=>mdecor,'grain'=>'length','edge_json'=>'{}','cut_length_mm'=>dims[0].round(3),'cut_width_mm'=>dims[1].round(3),'cut_thickness_mm'=>dims[2].round(3),'nestable'=>true,'source'=>'door_editor_drawer','source_key'=>key,'drawer_index'=>i+1,'door_editor'=>true}
          generated<<add_door_component(defn,coords,mat,meta)
        end
        cursor+=fh+gap
      end
      configs[key]={'mode'=>'drawers','drawer_count'=>count,'gap'=>gap,'side_thickness'=>side_t,'back_thickness'=>back_t,'bottom_thickness'=>bottom_t,'side_height'=>side_h,'runner_clearance'=>runner,'front_inset'=>front_inset,'box_inset'=>box_inset,'box_depth'=>box_d}
      defn.set_attribute(DICT,'snapshots_json',JSON.generate(snapshots));defn.set_attribute(DICT,'configs_json',JSON.generate(configs));defn.set_attribute(DICT,'enabled',true);defn.set_attribute(DICT,'version',VERSION)
      m.selection.clear;m.selection.add(inst);m.commit_operation;m.active_view.invalidate;aj.refresh_ui rescue nil
      {'ok'=>true,'pid'=>pid(inst),'message'=>"U krijuan #{count} sirtarë komplet: fronte + 2 anësore + prapë + fund për secilin. Cut List/Optimizer/Kantim lexojnë pjesët reale."}
    rescue=>e
      Sketchup.active_model.abort_operation rescue nil;raise e
    end

    def disable_source(req)
      inst=find_target(req['pid']||@target_pid);raise 'Korpusi nuk u gjet.' unless inst
      key=req['source_key'].to_s;raise 'Zgjidh derën/frontin.' if key.empty?
      m=Sketchup.active_model;m.start_operation('Door Editor PRO — OFF',true)
      inst.make_unique if inst.respond_to?(:make_unique);make_nested_unique!(inst.definition.entities)
      d=inst.definition;remove_generated_for(d,key)
      collect_fronts(d.entities).each do |row|
        next unless row['key'].to_s==key
        e=row['entity'];e.hidden=false rescue nil;e.delete_attribute(DICT,'hidden_source') rescue nil
      end
      configs=JSON.parse(d.get_attribute(DICT,'configs_json','{}').to_s) rescue {};configs.delete(key)
      snaps=JSON.parse(d.get_attribute(DICT,'snapshots_json','{}').to_s) rescue {};snaps.delete(key)
      if configs.empty?
        d.delete_attribute(DICT,'configs_json') rescue nil;d.delete_attribute(DICT,'snapshots_json') rescue nil;d.delete_attribute(DICT,'enabled') rescue nil
      else
        d.set_attribute(DICT,'configs_json',JSON.generate(configs));d.set_attribute(DICT,'snapshots_json',JSON.generate(snaps));d.set_attribute(DICT,'enabled',true)
      end
      m.selection.clear;m.selection.add(inst);m.commit_operation;m.active_view.invalidate;aj.refresh_ui rescue nil
      {'ok'=>true,'pid'=>pid(inst),'message'=>'OFF: u hoqën vetëm ndryshimet e këtij fronti dhe u rikthye fronti burim.'}
    rescue=>e
      Sketchup.active_model.abort_operation rescue nil;raise e
    end

    def reset(inst=nil)
      inst ||= find_target(@target_pid); raise 'Korpusi nuk u gjet.' unless inst
      m=Sketchup.active_model;m.start_operation('Door Editor PRO — Rikthe',true)
      inst.make_unique if inst.respond_to?(:make_unique)
      make_nested_unique!(inst.definition.entities)
      d=inst.definition; remove_generated_for(d)
      aj.part_entities_recursive(d.entities).each do |e|
        if (e.get_attribute(DICT,'hidden_source',false) rescue false)
          e.hidden=false rescue nil;e.delete_attribute(DICT,'hidden_source') rescue nil
        end
      end
      %w[enabled configs_json snapshots_json version].each{|k|d.delete_attribute(DICT,k) rescue nil}
      m.commit_operation;m.active_view.invalidate;aj.refresh_ui rescue nil
      {'ok'=>true,'pid'=>pid(inst),'message'=>'Dyert origjinale u rikthyen; ndarjet e Door Editor PRO u hoqën.'}
    rescue=>e
      Sketchup.active_model.abort_operation rescue nil;raise e
    end

    def enabled_definition?(definition)
      definition && (definition.get_attribute(DICT,'enabled',false) rescue false) ? true:false
    end

    def with_disabled(definition)
      old=definition.get_attribute(DICT,'enabled',false) rescue false
      definition.set_attribute(DICT,'enabled',false) rescue nil
      yield
    ensure
      definition.set_attribute(DICT,'enabled',old) rescue nil
    end

    def generated_rows(definition)
      aj.part_entities_recursive(definition.entities).select{|e|(e.get_attribute(DICT,'generated',false) rescue false)}.map do |e|
        code=e.get_attribute(aj::PART_DICT,'code','').to_s;name=e.get_attribute(aj::PART_DICT,'name','Pjesë').to_s;role=e.get_attribute(aj::PART_DICT,'role','Front').to_s
        l=e.get_attribute(aj::PART_DICT,'cut_length_mm',0).to_f;w=e.get_attribute(aj::PART_DICT,'cut_width_mm',0).to_f;t=e.get_attribute(aj::PART_DICT,'cut_thickness_mm',0).to_f
        mat=e.get_attribute(aj::PART_DICT,'material','').to_s;decor=e.get_attribute(aj::PART_DICT,'decor','').to_s;grain=e.get_attribute(aj::PART_DICT,'grain','auto').to_s
        edge=JSON.parse(e.get_attribute(aj::PART_DICT,'edge_json','{}').to_s) rescue {}
        role_sq=case role;when 'Drawer' then 'Front sirtari';when 'DrawerSide' then 'Anësore sirtari';when 'DrawerBack' then 'Prapa sirtari';when 'DrawerBottom' then 'Fundi sirtari';else 'Dera / Fronti';end
        {'code'=>code,'name'=>name,'role'=>role,'role_sq'=>role_sq,'length'=>l,'width'=>w,'thickness'=>t,'quantity'=>1,'material'=>mat,'decor'=>decor,'grain'=>grain,'edge'=>edge,
         'category'=>(role=='Front'||role=='Drawer' ? 'Front' : 'Panel'),'notes'=>'Door Editor PRO — komponent real','ops'=>[],'nestable'=>true,'source'=>e.get_attribute(aj::PART_DICT,'source','door_editor_pro').to_s,'door_editor'=>true}
      end
    end

    def replaced_codes(definition)
      h=JSON.parse(definition.get_attribute(DICT,'configs_json','{}').to_s) rescue {}
      h.keys.map(&:to_s)
    end

    def merge_rows(inst,base_rows)
      d=inst.definition; replaced=replaced_codes(d); rows=Array(base_rows).reject{|r|r['role'].to_s=='Front' && replaced.include?(r['code'].to_s)}
      rows + generated_rows(d)
    end
  end
end
