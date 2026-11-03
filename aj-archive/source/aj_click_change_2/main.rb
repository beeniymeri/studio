# encoding: UTF-8
require 'sketchup.rb'
module AJClickChange2SQ
  ROOT = File.dirname(__FILE__)
  CATALOG = {
    "Pajisje kuzhine" => ["1-PRODUITS CUISINE CLC2.skp", "2-PRODUITS CUISINE CLC2.skp", "3-PRODUITS CUISINE CLC2.skp", "4-PRODUITS CUISINE CLC2.skp", "5-PRODUITS CUISINE CLC2.skp", "6-PRODUITS CUISINE CLC2.skp", "7-PRODUITS CUISINE CLC2.skp", "8-PRODUITS CUISINE CLC2.skp", "9-PRODUITS CUISINE CLC2.skp", "10-PRODUITS CUISINE CLC2.skp", "11-PRODUITS CUISINE CLC2.skp", "12-PRODUITS CUISINE CLC2.skp", "13-PRODUITS CUISINE CLC2.skp", "14-PRODUITS CUISINE CLC2.skp", "15-PRODUITS CUISINE CLC2.skp", "16-PRODUITS CUISINE CLC2.skp", "17-PRODUITS CUISINE CLC2.skp", "18-PRODUITS CUISINE CLC2.skp", "19-PRODUITS CUISINE CLC2.skp", "20-PRODUITS CUISINE CLC2.skp", "21-PRODUITS CUISINE CLC2.skp", "22-PRODUITS CUISINE CLC2.skp", "23-PRODUITS CUISINE CLC2.skp", "24-PRODUITS CUISINE CLC2.skp"],
    "Kuti / Korpus" => ["1-BOX CLC2.skp", "2-BOX CLC2.skp", "3-BOX CLC2.skp", "4-BOX CLC2.skp", "5-BOX CLC2.skp", "6-BOX CLC2.skp"],
    "Prerje djathtas 60" => ["1-COUPE DROITE M60 CLC2.skp", "2-COUPE DROITE M60 CLC2.skp", "3-COUPE DROITE M60 CLC2.skp", "4-COUPE DROITE M60 CLC2.skp", "5-COUPE DROITE M60 CLC2.skp", "6-COUPE DROITE M60 CLC2.skp", "7-COUPE DROITE M60 CLC2.skp", "8-COUPE DROITE M60 CLC2.skp", "9-COUPE DROITE M60 CLC2.skp", "10-COUPE DROITE M60 CLC2.skp", "11-COUPE DROITE M60 CLC2.skp", "12-COUPE DROITE M60 CLC2.skp", "13-COUPE DROITE M60 CLC2.skp", "14-COUPE DROITE M60 CLC2.skp", "15-COUPE DROITE M60 CLC2.skp", "16-COUPE DROITE M60 CLC2.skp", "17-COUPE DROITE M60 CLC2.skp", "18-COUPE DROITE M60 CLC2.skp"],
    "Prerje djathtas 80" => ["1-COUPE DROITE M80 CLC2.skp", "2-COUPE DROITE M80 CLC2.skp", "3-COUPE DROITE M80 CLC2.skp", "4-COUPE DROITE M80 CLC2.skp", "5-COUPE DROITE M80 CLC2.skp", "6-COUPE DROITE M80 CLC2.skp", "7-COUPE DROITE M80 CLC2.skp", "8-COUPE DROITE M80 CLC2.skp", "9-COUPE DROITE M80 CLC2.skp", "10-COUPE DROITE M80 CLC2.skp", "11-COUPE DROITE M80 CLC2.skp", "12-COUPE DROITE M80 CLC2.skp"],
    "Prerje majtas 60" => ["1-COUPE GAUCHE M60 CLC2.skp", "2-COUPE GAUCHE M60 CLC2.skp", "3-COUPE GAUCHE M60 CLC2.skp", "4-COUPE GAUCHE M60 CLC2.skp", "5-COUPE GAUCHE M60 CLC2.skp", "6-COUPE GAUCHE M60 CLC2.skp", "7-COUPE GAUCHE M60 CLC2.skp", "8-COUPE GAUCHE M60 CLC2.skp", "9-COUPE GAUCHE M60 CLC2.skp", "10-COUPE GAUCHE M60 CLC2.skp", "11-COUPE GAUCHE M60 CLC2.skp", "12-COUPE GAUCHE M60 CLC2.skp", "13-COUPE GAUCHE M60 CLC2.skp", "14-COUPE GAUCHE M60 CLC2.skp", "15-COUPE GAUCHE M60 CLC2.skp", "16-COUPE GAUCHE M60 CLC2.skp", "17-COUPE GAUCHE M60 CLC2.skp", "18-COUPE GAUCHE M60 CLC2.skp"],
    "Prerje majtas 80" => ["1-COUPE GAUCHE M80 CLC2.skp", "2-COUPE GAUCHE M80 CLC2.skp", "3-COUPE GAUCHE M80 CLC2.skp", "4-COUPE GAUCHE M80 CLC2.skp", "5-COUPE GAUCHE M80 CLC2.skp", "6-COUPE GAUCHE M80 CLC2.skp", "7-COUPE GAUCHE M80 CLC2.skp", "8-COUPE GAUCHE M80 CLC2.skp", "9-COUPE GAUCHE M80 CLC2.skp", "10-COUPE GAUCHE M80 CLC2.skp", "11-COUPE GAUCHE M80 CLC2.skp", "12-COUPE GAUCHE M80 CLC2.skp"],
    "Lavaman 60" => ["1-EVIER M60 CLC2.skp", "2-EVIER M60 CLC2.skp", "3-EVIER M60 CLC2.skp", "4-EVIER M60 CLC2.skp", "5-EVIER M60 CLC2.skp", "6-EVIER M60 CLC2.skp", "7-EVIER M60 CLC2.skp", "8-EVIER M60 CLC2.skp", "9-EVIER M60 CLC2.skp", "10-EVIER M60 CLC2.skp", "11-EVIER M60 CLC2.skp", "12-EVIER M60 CLC2.skp", "13-EVIER M60 CLC2.skp", "14-EVIER M60 CLC2.skp", "15-EVIER M60 CLC2.skp", "16-EVIER M60 CLC2.skp", "17-EVIER M60 CLC2.skp", "18-EVIER M60 CLC2.skp"],
    "Lavaman 80" => ["1-EVIER M80 CLC2.skp", "2-EVIER M80 CLC2.skp", "3-EVIER M80 CLC2.skp", "4-EVIER M80 CLC2.skp", "5-EVIER M80 CLC2.skp", "6-EVIER M80 CLC2.skp", "7-EVIER M80 CLC2.skp", "8-EVIER M80 CLC2.skp", "9-EVIER M80 CLC2.skp", "10-EVIER M80 CLC2.skp", "11-EVIER M80 CLC2.skp", "12-EVIER M80 CLC2.skp"],
    "Furrë" => ["1-FOUR H60 CLC2.skp", "2-FOUR H60 CLC2.skp", "3-FOUR H60 CLC2.skp", "4-FOUR H60 CLC2.skp", "5-FOUR H60 CLC2.skp", "6-FOUR H60 CLC2.skp"],
    "Aspirator" => ["1-HOTTE ASPIRANTE CLC2.skp", "2-HOTTE ASPIRANTE CLC2.skp", "3-HOTTE ASPIRANTE CLC2.skp", "4-HOTTE ASPIRANTE CLC2.skp", "5-HOTTE ASPIRANTE CLC2.skp", "6-HOTTE ASPIRANTE CLC2.skp", "7-HOTTE ASPIRANTE CLC2.skp"],
    "Mikrovalë 35" => ["1-MICRO H35 CLC2.skp", "2-MICRO H35 CLC2.skp", "3-MICRO H35 CLC2.skp"],
    "Mikrovalë 40" => ["1-MICRO H40 CLC2.skp", "2-MICRO H40 CLC2.skp", "3-MICRO H40 CLC2.skp", "4-MICRO H40 CLC2.skp", "5-MICRO H40 CLC2.skp", "6-MICRO H40 CLC2.skp"],
    "Mikrovalë 45" => ["1-MICRO H45 CLC2.skp", "2-MICRO H45 CLC2.skp", "3-MICRO H45 CLC2.skp", "4-MICRO H45 CLC2.skp", "5-MICRO H45 CLC2.skp", "6-MICRO H45 CLC2.skp"],
    "Këmbë mobiljeje" => ["1-PIED MEUBLE BAS CLC2.skp", "2-PIED MEUBLE BAS CLC2.skp", "3-PIED MEUBLE BAS CLC2.skp", "4-PIED MEUBLE BAS CLC2.skp"],
    "Banak bari" => ["1-PLATEAU BAR CLC2.skp", "2-PLATEAU BAR CLC2.skp", "3-PLATEAU BAR CLC2.skp"],
    "Fruta dekorative" => ["1-PNGFRUITS CLC2.skp", "2-PNGFRUITS CLC2.skp", "3-PNGFRUITS CLC2.skp", "4-PNGFRUITS CLC2.skp", "5-PNGFRUITS CLC2.skp"],
    "Doreza" => ["1-POIGNEE CLC2.skp", "2-POIGNEE CLC2.skp", "3-POIGNEE CLC2.skp", "4-POIGNEE CLC2.skp", "5-POIGNEE CLC2.skp", "6-POIGNEE CLC2.skp", "7-POIGNEE CLC2.skp", "8-POIGNEE CLC2.skp", "9-POIGNEE CLC2.skp", "10-POIGNEE CLC2.skp", "11-POIGNEE CLC2.skp", "12-POIGNEE CLC2.skp", "13-POIGNEE CLC2.skp", "14-POIGNEE CLC2.skp", "15-POIGNEE CLC2.skp", "16-POIGNEE CLC2.skp"],
    "Priza" => ["1-PRISEELC CLC2.skp", "2-PRISEELC CLC2.skp", "3-PRISEELC CLC2.skp", "4-PRISEELC CLC2.skp", "5-PRISEELC CLC2.skp", "6-PRISEELC CLC2.skp", "7-PRISEELC CLC2.skp"],
    "Rubinet" => ["1-ROBINET CLC2.skp", "2-ROBINET CLC2.skp", "3-ROBINET CLC2.skp", "4-ROBINET CLC2.skp", "5-ROBINET CLC2.skp", "6-ROBINET CLC2.skp", "7-ROBINET CLC2.skp"],
    "Cokëll" => ["1-SOCLE MEUBLE CLC2.skp"],
    "Pllaka gatimi" => ["1-TABLE DE CUISSON CLC2.skp", "2-TABLE DE CUISSON CLC2.skp", "3-TABLE DE CUISSON CLC2.skp", "4-TABLE DE CUISSON CLC2.skp", "5-TABLE DE CUISSON CLC2.skp", "6-TABLE DE CUISSON CLC2.skp", "7-TABLE DE CUISSON CLC2.skp", "8-TABLE DE CUISSON CLC2.skp", "9-TABLE DE CUISSON CLC2.skp", "10-TABLE DE CUISSON CLC2.skp", "11-TABLE DE CUISSON CLC2.skp", "12-TABLE DE CUISSON CLC2.skp", "13-TABLE DE CUISSON CLC2.skp", "14-TABLE DE CUISSON CLC2.skp", "15-TABLE DE CUISSON CLC2.skp", "16-TABLE DE CUISSON CLC2.skp", "17-TABLE DE CUISSON CLC2.skp", "18-TABLE DE CUISSON CLC2.skp", "19-TABLE DE CUISSON CLC2.skp", "20-TABLE DE CUISSON CLC2.skp"],
    "Karrige bari" => ["1-TABOURETBAR CLC2.skp", "2-TABOURETBAR CLC2.skp", "3-TABOURETBAR CLC2.skp", "4-TABOURETBAR CLC2.skp", "5-TABOURETBAR CLC2.skp", "6-TABOURETBAR CLC2.skp", "7-TABOURETBAR CLC2.skp", "8-TABOURETBAR CLC2.skp"],
    "Vazo" => ["1-VASEFLEURS CLC2.skp", "2-VASEFLEURS CLC2.skp", "3-VASEFLEURS CLC2.skp", "4-VASEFLEURS CLC2.skp", "5-VASEFLEURS CLC2.skp", "6-VASEFLEURS CLC2.skp", "7-VASEFLEURS CLC2.skp", "8-VASEFLEURS CLC2.skp", "9-VASEFLEURS CLC2.skp", "10-VASEFLEURS CLC2.skp"],
    "Hottes Aspirante Clc2" => ["HOTTES ASPIRANTE CLC2.skp"],
    "Pieds Meuble 45D Clc2 - Exploser" => ["PIEDS MEUBLE 45D CLC2 - EXPLOSER.skp"],
    "Pieds Meuble 45G Clc2 - Exploser" => ["PIEDS MEUBLE 45G CLC2 - EXPLOSER.skp"],
    "Pieds Meuble Clc2 - Exploser" => ["PIEDS MEUBLE CLC2 - EXPLOSER.skp"],
    "Plan Bar Clc2" => ["PLAN BAR CLC2.skp"],
    "Plan De Travail Dynamique Clc2" => ["PLAN DE TRAVAIL DYNAMIQUE CLC2.skp"],
    "Table Sur Pied Clc2" => ["TABLE SUR PIED CLC2.skp"],
    "Tables De Cuisson Clc2" => ["TABLES DE CUISSON CLC2.skp"]
  }.freeze
  @index = Hash.new(0)
  @last_pid = {}

  def self.choose(name)
    mod = Sketchup.active_model
    return unless mod
    files = CATALOG[name]
    return if files.nil? || files.empty?
    sel = mod.selection
    current = sel.first if sel.length == 1
    unless current.nil? || current.valid?
      current = nil
    end
    if current && !(current.is_a?(Sketchup::ComponentInstance) || current.is_a?(Sketchup::Group) || current.is_a?(Sketchup::Face))
      UI.messagebox('Zgjidh një komponent, grup ose faqe.')
      return
    end
    # Successive clicks on the same object advance through the same model family.
    pid = current && current.respond_to?(:persistent_id) ? current.persistent_id : nil
    if pid && @last_pid[name] == pid
      @index[name] = (@index[name] + 1) % files.length
    else
      @index[name] = 0
    end
    file = File.join(ROOT, 'models', files[@index[name]])
    unless File.file?(file)
      UI.messagebox('Nuk u gjet modeli: ' + file)
      return
    end
    begin
      definition = mod.definitions.load(file)
      if current
        mod.start_operation('Ndërro ' + name, true)
        begin
          transform = current.transformation if current.respond_to?(:transformation)
          if !transform
            bounds = current.bounds
            transform = Geom::Transformation.translation(bounds.center)
          end
          parent = current.parent
          entities = parent.respond_to?(:entities) ? parent.entities : mod.active_entities
          entities = mod.active_entities if !entities.respond_to?(:add_instance)
          new_obj = entities.add_instance(definition, transform)
          current.erase!
          sel.clear
          sel.add(new_obj)
          @last_pid[name] = new_obj.persistent_id
          mod.commit_operation
        rescue => e
          mod.abort_operation
          raise e
        end
      else
        mod.place_component(definition, false)
        @last_pid.delete(name)
      end
    rescue => e
      UI.messagebox('Gabim gjatë vendosjes: ' + e.message)
    end
  end

  def self.install
    menu = UI.menu('Extensions').add_submenu('AJ Click Change 2 – Shqip')
    toolbar = UI::Toolbar.new('AJ Click Change 2 – Shqip (ikonat origjinale)')
    # Ikonat dhe rendi sipas panelit origjinal Click-Change 2.
    # Kategorite e tjera mbeten ne meny; nuk shtohen ikona te perseritura.
    icon_categories = [
      ['change_01.png', 'Doreza'],
      ['change_02.png', 'Këmbë mobiljeje'],
      ['change_03.png', 'Furrë'],
      ['change_04.png', 'Mikrovalë 40'],
      ['change_05.png', 'Pllaka gatimi'],
      ['change_06.png', 'Aspirator'],
      ['change_07.png', 'Lavaman 60'],
      ['change_08.png', 'Lavaman 80'],
      ['change_09.png', 'Rubinet'],
      ['change_11.png', 'Priza'],
      ['change_13.png', 'Table Sur Pied Clc2'],
      ['change_14.png', 'Banak bari'],
      ['change_14a.png', 'Plan Bar Clc2'],
      ['change_15.png', 'Karrige bari'],
      ['change_16.png', 'Pajisje kuzhine'],
      ['change_17.png', 'Kuti / Korpus'],
      ['change_18.png', 'Fruta dekorative'],
      ['change_19.png', 'Vazo']
    ]
    commands = {}
    CATALOG.each_key do |name|
      command = UI::Command.new(name) { choose(name) }
      command.tooltip = name
      command.status_bar_text = 'Pa selektim: vendos modelin. Me selektim: nderroje direkt. Klikim tjeter: varianti pasues.'
      commands[name] = command
      menu.add_item(command)
    end
    icon_categories.each do |filename, name|
      command = commands[name]
      next unless command
      icon = File.join(ROOT, 'icons', filename)
      if File.file?(icon)
        command.small_icon = icon
        command.large_icon = icon
      end
      toolbar.add_item(command)
    end
    toolbar.restore
  end
  install unless @installed
  @installed = true
end
