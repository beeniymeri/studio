# encoding: UTF-8
require 'sketchup.rb'
require 'json'

module ArmendiCabinetStudioPro
  module CustomCabinetPartEditorPro
    extend self

    VERSION = '5.6.100'.freeze
    DICT = 'AJ_CUSTOM_CABINET_PART_EDITOR_PRO'.freeze

    ROLE_OPTIONS = [
      ['CustomPanel','Panel custom / trup'],
      ['Shelf','Raft'],
      ['Divider','Ndarëse vertikale'],
      ['FillerPanel','Lajsne / panel lidhës'],
      ['Back','Shpinë'],
      ['Front','Front / derë'],
      ['Bottom','Fund'],
      ['Top','Tavan']
    ].freeze

    PRESETS = [
      ['free','Manual / i lirë'],
      ['left_side','Anësore majtas'],
      ['right_side','Anësore djathtas'],
      ['shelf','Raft horizontal'],
      ['center_divider','Ndarëse vertikale në qendër'],
      ['back','Shpinë'],
      ['blind_filler_left','Lajsne blind corner — majtas'],
      ['blind_filler_right','Lajsne blind corner — djathtas']
    ].freeze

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
      aj.selected_cabinet_instance rescue nil
    end

    def settings_for(d)
      JSON.parse(d.get_attribute(DICT,'settings_json','{}').to_s)
    rescue
      {}
    end

    def payload(inst)
      q=aj.quick_payload(inst)
      s=settings_for(inst.definition)
      {
        'pid'=>pid(inst),
        'name'=>q['name'], 'code'=>q['code'],
        'width'=>q['width'].to_f, 'height'=>q['height'].to_f, 'depth'=>q['depth'].to_f,
        'panel'=>q['panel_thickness_mm'].to_f,
        'parts'=>Array(s['parts']),
        'roles'=>ROLE_OPTIONS.map{|id,name|{'id'=>id,'name'=>name}},
        'presets'=>PRESETS.map{|id,name|{'id'=>id,'name'=>name}}
      }
    end

    def html_path
      File.join(__dir__,'aj_cabinet','ui','custom_cabinet_part_editor_pro.html')
    end

    def show(inst=nil)
      inst ||= find_target
      raise 'Selekto një korpus në SketchUp.' unless inst && inst.valid?
      @target_pid=pid(inst)
      if @dialog && @dialog.visible?
        @dialog.bring_to_front; push; return
      end
      @dialog=UI::HtmlDialog.new(
        dialog_title:'AJ Cabinet — Custom Part Editor PRO',
        preferences_key:'AJCustomCabinetPartEditorPro_v1',
        scrollable:true,resizable:true,width:1120,height:780,min_width:920,min_height:640,
        style:UI::HtmlDialog::STYLE_DIALOG
      )
      @dialog.set_file(html_path)
      @dialog.add_action_callback('customPartReady'){|_c,_| push }
      @dialog.add_action_callback('customPartApply') do |_c,raw|
        begin
          r=apply(JSON.parse(raw.to_s)); @target_pid=r['pid']; r['bootstrap']=payload(find_target(@target_pid))
          @dialog.execute_script("window.CustomPartPro.result(#{JSON.generate(r)})")
        rescue=>e
          @dialog.execute_script("window.CustomPartPro.error(#{JSON.generate(e.message)})") rescue nil
        end
      end
      @dialog.add_action_callback('customPartReset') do |_c,_|
        begin
          i=find_target(@target_pid); n=remove_generated(i.definition); i.definition.set_attribute(DICT,'settings_json','{}')
          Sketchup.active_model.active_view.invalidate; aj.refresh_ui rescue nil
          r={'ok'=>true,'pid'=>pid(i),'message'=>"U hoqën #{n} pjesë custom."}; r['bootstrap']=payload(i)
          @dialog.execute_script("window.CustomPartPro.result(#{JSON.generate(r)})")
        rescue=>e
          @dialog.execute_script("window.CustomPartPro.error(#{JSON.generate(e.message)})") rescue nil
        end
      end
      @dialog.show
    rescue=>e
      UI.messagebox("Custom Part Editor PRO nuk u hap.\n\n#{e.message}")
    end

    def push
      i=find_target(@target_pid)
      @dialog.execute_script("window.CustomPartPro.boot(#{JSON.generate(payload(i))})") if i && @dialog
    rescue
      nil
    end

    def remove_generated(definition)
      v=aj.part_entities_recursive(definition.entities).select{|e|(e.get_attribute(DICT,'generated',false) rescue false)}
      v.each{|e|e.erase! if e.valid?}
      v.length
    rescue
      0
    end

    def visual_mat_for_role(definition, role)
      aliases = case role.to_s
                when 'Front' then %w[Front Door DoorLeft DoorRight]
                when 'Back' then %w[Back]
                when 'FillerPanel' then %w[FillerPanel SideLeft SideRight]
                when 'Shelf' then %w[Shelf Bottom]
                when 'Divider' then %w[Divider SideLeft SideRight]
                else %w[SideLeft SideRight Bottom Top Shelf]
                end
      e=aj.part_entities_recursive(definition.entities).find{|x|aliases.include?(x.get_attribute(aj::PART_DICT,'role','').to_s)} rescue nil
      m=e.material rescue nil
      kids=e.is_a?(Sketchup::Group) ? e.entities : (e.is_a?(Sketchup::ComponentInstance) ? e.definition.entities : nil) rescue nil
      m ||= kids.grep(Sketchup::Face).map{|f|f.material}.compact.first rescue nil if kids
      m
    rescue
      nil
    end

    def role_material_meta(definition, role)
      kind = aj.material_role_for({'role'=>role,'name'=>role}) rescue 'body'
      p = aj.role_material_profile_for_definition(definition) rescue {}
      r = p[kind] || p['body'] || {}
      [r['material'].to_s, r['decor'].to_s]
    rescue
      ['','']
    end

    def add_part(definition,p,index)
      dx=p['dx'].to_f; dy=p['dy'].to_f; dz=p['dz'].to_f
      raise "Pjesa #{index+1}: dimensionet duhet të jenë > 0." if [dx,dy,dz].any?{|v|v<=0}
      role=p['role'].to_s.empty? ? 'CustomPanel' : p['role'].to_s
      name=p['name'].to_s.empty? ? "Panel custom #{index+1}" : p['name'].to_s
      code="CP-#{(index+1).to_s.rjust(3,'0')}"
      material_name,decor=role_material_meta(definition,role)
      mat=visual_mat_for_role(definition,role) || aj.material_for(Sketchup.active_model,'AJ_CUSTOM_PANEL','#E6E8EB')
      dims=[dx.abs,dy.abs,dz.abs].sort.reverse
      edge = p['edge'].is_a?(Hash) ? p['edge'] : {'front'=>'1 mm','back'=>'Pa bordurë','left'=>'0.4 mm','right'=>'0.4 mm'}
      meta={
        'code'=>code,'name'=>name,'role'=>role,'material'=>material_name,'decor'=>decor,'grain'=>'auto',
        'edge_json'=>JSON.generate(edge),'cut_length_mm'=>dims[0].round(3),'cut_width_mm'=>dims[1].round(3),'cut_thickness_mm'=>dims[2].round(3),
        'nestable'=>true,'source'=>'custom_part_editor_pro','custom_part_editor'=>true
      }
      g=aj.add_poly_box(definition.entities,aj.box_vertices_mm(p['x'].to_f,p['y'].to_f,p['z'].to_f,dx,dy,dz),mat,meta)
      i=g.respond_to?(:to_component) ? g.to_component : g
      meta.each{|k,v| i.set_attribute(aj::PART_DICT,k,v) rescue nil}
      i.set_attribute(DICT,'generated',true); i.set_attribute(DICT,'version',VERSION)
      if i.is_a?(Sketchup::ComponentInstance)
        i.name=name; i.definition.name="AJ Custom #{code} #{name}"
        meta.each{|k,v|i.definition.set_attribute(aj::PART_DICT,k,v) rescue nil}
        i.definition.set_attribute(DICT,'generated_definition',true)
      end
      i
    end

    def apply(req)
      inst=find_target(req['pid']||@target_pid)
      raise 'Korpusi nuk u gjet.' unless inst && inst.valid?
      m=Sketchup.active_model
      m.start_operation('Custom Part Editor PRO — Apliko',true)
      inst.make_unique if inst.respond_to?(:make_unique) && inst.definition.instances.length>1
      d=inst.definition
      remove_generated(d)
      parts=Array(req['parts']).first(80)
      parts.each_with_index{|p,i| add_part(d,p,i)}
      d.set_attribute(DICT,'enabled',!parts.empty?)
      d.set_attribute(DICT,'version',VERSION)
      d.set_attribute(DICT,'settings_json',JSON.generate({'parts'=>parts}))
      d.set_attribute(aj::DICT,'custom_part_editor_ready',true)
      d.set_attribute(aj::DICT,'custom_part_count',parts.length)
      d.set_attribute(aj::DICT,'bom_refresh_at',Time.now.to_i)
      m.commit_operation
      m.active_view.invalidate
      aj.refresh_ui rescue nil
      {'ok'=>true,'pid'=>pid(inst),'message'=>"U aplikuan #{parts.length} pjesë custom në korpus. Pjesët janë aktive në Workplace, Cut List dhe Optimizer."}
    rescue=>e
      m.abort_operation rescue nil
      raise e
    end

    def enabled_definition?(d)
      d && (d.get_attribute(DICT,'enabled',false) rescue false) ? true : false
    end

    def with_disabled(d)
      old=d.get_attribute(DICT,'enabled',false) rescue false
      d.set_attribute(DICT,'enabled',false) rescue nil
      yield
    ensure
      d.set_attribute(DICT,'enabled',old) rescue nil
    end

    def generated_rows(d)
      aj.part_entities_recursive(d.entities).select{|e|(e.get_attribute(DICT,'generated',false) rescue false)}.map do |e|
        edge=JSON.parse(e.get_attribute(aj::PART_DICT,'edge_json','{}').to_s) rescue {}
        {
          'code'=>e.get_attribute(aj::PART_DICT,'code','').to_s,
          'name'=>e.get_attribute(aj::PART_DICT,'name','Panel custom').to_s,
          'role'=>e.get_attribute(aj::PART_DICT,'role','CustomPanel').to_s,
          'length'=>e.get_attribute(aj::PART_DICT,'cut_length_mm',0).to_f,
          'width'=>e.get_attribute(aj::PART_DICT,'cut_width_mm',0).to_f,
          'thickness'=>e.get_attribute(aj::PART_DICT,'cut_thickness_mm',0).to_f,
          'quantity'=>1,
          'material'=>e.get_attribute(aj::PART_DICT,'material','').to_s,
          'decor'=>e.get_attribute(aj::PART_DICT,'decor','').to_s,
          'grain'=>'auto','edge'=>edge,'category'=>'Panel','notes'=>'Custom Part Editor PRO — pjesë reale në korpus',
          'ops'=>[],'nestable'=>true,'source'=>'custom_part_editor_pro'
        }
      end
    end

    def merge_rows(inst,base_rows)
      Array(base_rows)+generated_rows(inst.definition)
    end
  end
end
