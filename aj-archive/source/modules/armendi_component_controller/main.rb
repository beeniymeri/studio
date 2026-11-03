# frozen_string_literal: true

require 'sketchup.rb'
require 'json'

module ArmendiJetishi
  module ComponentController
    extend self

    PLUGIN_NAME = 'Armendi Component Controller PRO'
    VERSION = '1.3.0'
    DIALOG_WIDTH = 370
    DIALOG_HEIGHT = 760
    MAX_SELECTION = 50

    class SelectionWatcher < Sketchup::SelectionObserver
      def onSelectionBulkChange(_selection)
        ArmendiJetishi::ComponentController.selection_changed
      end

      def onSelectionAdded(_selection, _entity)
        ArmendiJetishi::ComponentController.selection_changed
      end

      def onSelectionRemoved(_selection, _entity)
        ArmendiJetishi::ComponentController.selection_changed
      end
      alias_method :onSelectedRemoved, :onSelectionRemoved

      def onSelectionCleared(_selection)
        ArmendiJetishi::ComponentController.selection_changed
      end
    end

    class AppWatcher < Sketchup::AppObserver
      def onNewModel(model)
        ArmendiJetishi::ComponentController.reset_chain(false)
        ArmendiJetishi::ComponentController.attach_selection_observer(model)
      end

      def onOpenModel(model)
        ArmendiJetishi::ComponentController.reset_chain(false)
        ArmendiJetishi::ComponentController.attach_selection_observer(model)
      end
    end

    def install
      @selection_watcher ||= SelectionWatcher.new
      @app_watcher ||= AppWatcher.new
      Sketchup.add_observer(@app_watcher)
      reset_chain(false) unless defined?(@chain_members)
      attach_selection_observer(Sketchup.active_model)
      selection_changed
    end

    def attach_selection_observer(model)
      return unless model

      selection = model.selection
      if @observed_selection && @observed_selection != selection
        begin
          @observed_selection.remove_observer(@selection_watcher)
        rescue StandardError
          nil
        end
      end

      @observed_selection = selection
      selection.add_observer(@selection_watcher)
      selection_changed
    rescue StandardError => e
      puts "[#{PLUGIN_NAME}] Observer error: #{e.message}"
    end

    def selection_changed
      return if @selection_update_pending

      @selection_update_pending = true
      UI.start_timer(0, false) do
        @selection_update_pending = false
        refresh_for_selection
      rescue StandardError => e
        @selection_update_pending = false
        puts "[#{PLUGIN_NAME}] Selection refresh error: #{e.message}"
      end
    end

    def refresh_for_selection
      model = Sketchup.active_model
      return close_dialog unless model

      items = controllable_selection(model)
      if items.empty? || items.length > MAX_SELECTION
        close_dialog
        return
      end

      maybe_auto_chain(items.first) if items.length == 1
      ensure_dialog
      update_dialog_state
    end

    def controllable_selection(model = Sketchup.active_model)
      return [] unless model

      model.selection.to_a.select { |entity| controllable?(entity) }
    end

    def controllable?(entity)
      entity.is_a?(Sketchup::ComponentInstance) || entity.is_a?(Sketchup::Group)
    end

    def ensure_dialog
      return if @dialog && @dialog.visible?

      close_dialog
      @dialog = UI::HtmlDialog.new(
        dialog_title: PLUGIN_NAME,
        preferences_key: 'armendi_component_controller_pro',
        scrollable: true,
        resizable: true,
        width: DIALOG_WIDTH,
        height: DIALOG_HEIGHT,
        min_width: 330,
        min_height: 560,
        max_width: 560,
        max_height: 980,
        style: UI::HtmlDialog::STYLE_UTILITY
      )

      @dialog.set_file(File.join(__dir__, 'ui.html'))
      register_callbacks(@dialog)
      @dialog.set_on_closed { @dialog = nil }
      @dialog.show
    end

    def close_dialog
      return unless @dialog

      begin
        @dialog.close if @dialog.visible?
      rescue StandardError
        nil
      ensure
        @dialog = nil
      end
    end

    def register_callbacks(dialog)
      dialog.add_action_callback('ready') { |_ctx, _payload| update_dialog_state }

      dialog.add_action_callback('position') do |_ctx, payload|
        data = parse_payload(payload)
        @dialog&.set_position(data['x'].to_i, data['y'].to_i)
      end

      dialog.add_action_callback('move') do |_ctx, payload|
        data = parse_payload(payload)
        move_selected(data['direction'], data['step_mm'])
      end

      dialog.add_action_callback('rotate') do |_ctx, payload|
        data = parse_payload(payload)
        rotate_selected(data['axis'], data['degrees'])
      end

      dialog.add_action_callback('join') { |_ctx, _payload| join_selected }

      dialog.add_action_callback('snap') do |_ctx, payload|
        data = parse_payload(payload)
        snap_selected(data['mode'])
      end

      dialog.add_action_callback('align') do |_ctx, payload|
        data = parse_payload(payload)
        align_selected(data['mode'])
      end

      dialog.add_action_callback('chain_start') do |_ctx, payload|
        data = parse_payload(payload)
        set_chain_start(data['direction'], data['gap_mm'])
      end

      dialog.add_action_callback('chain_auto') do |_ctx, payload|
        data = parse_payload(payload)
        set_auto_chain(data['direction'], data['enabled'], data['gap_mm'])
      end

      dialog.add_action_callback('chain_place') do |_ctx, payload|
        data = parse_payload(payload)
        place_next_selected(data['direction'], data['gap_mm'])
      end

      dialog.add_action_callback('chain_arrange') do |_ctx, payload|
        data = parse_payload(payload)
        arrange_selected_sequence(data['direction'], data['gap_mm'])
      end

      dialog.add_action_callback('chain_reset') { |_ctx, _payload| reset_chain(true) }

      dialog.add_action_callback('undo') do |_ctx, _payload|
        Sketchup.undo
        selection_changed
      end
    end

    def parse_payload(payload)
      return {} if payload.nil? || payload.to_s.empty?

      JSON.parse(payload.to_s)
    rescue JSON::ParserError
      {}
    end

    # -------------------------------------------------------------------------
    # BASIC MOVE / ROTATE
    # -------------------------------------------------------------------------

    def move_selected(direction, step_mm)
      entity = single_selected_entity
      return unless entity

      step = numeric_or_default(step_mm, 10.0).mm
      vector = case direction.to_s
               when 'left' then Geom::Vector3d.new(-step, 0, 0)
               when 'right' then Geom::Vector3d.new(step, 0, 0)
               when 'forward' then Geom::Vector3d.new(0, -step, 0)
               when 'back' then Geom::Vector3d.new(0, step, 0)
               when 'up' then Geom::Vector3d.new(0, 0, step)
               when 'down' then Geom::Vector3d.new(0, 0, -step)
               else return
               end

      model = Sketchup.active_model
      model.start_operation('Component Controller - Move', true)
      entity.transform!(Geom::Transformation.translation(vector))
      model.commit_operation
      update_dialog_state
    rescue StandardError => e
      model.abort_operation if model
      show_error("Nuk u realizua levizja.\n#{e.message}")
    end

    def rotate_selected(axis_name, degrees_value)
      entity = single_selected_entity
      return unless entity

      degrees = numeric_or_default(degrees_value, 90.0)
      axis = case axis_name.to_s.upcase
             when 'X' then X_AXIS
             when 'Y' then Y_AXIS
             when 'Z' then Z_AXIS
             else return
             end

      origin = entity.transformation.origin
      rotation = Geom::Transformation.rotation(origin, axis, degrees.degrees)

      model = Sketchup.active_model
      model.start_operation('Component Controller - Rotate', true)
      entity.transform!(rotation)
      model.commit_operation
      update_dialog_state
    rescue StandardError => e
      model.abort_operation if model
      show_error("Nuk u realizua rrotullimi.\n#{e.message}")
    end

    # -------------------------------------------------------------------------
    # ASSEMBLY / SNAP / ALIGN
    # -------------------------------------------------------------------------

    def join_selected
      model = Sketchup.active_model
      items = controllable_selection(model)
      unless items.length == 2
        show_error('Per KRIJO ASSEMBLY duhet te selektosh saktesisht dy komponente ose grupe.')
        return
      end

      unless same_editing_context?(items[0], items[1], model)
        show_error('Komponentet duhet te jene ne te njejtin kontekst editimi.')
        return
      end

      model.start_operation('Component Controller - Krijo Assembly', true)
      group = model.active_entities.add_group(items)
      group.name = 'Armendi Assembly'
      model.selection.clear
      model.selection.add(group)
      model.commit_operation
      reset_chain(false)
      selection_changed
    rescue StandardError => e
      model.abort_operation if model
      show_error("Nuk u realizua Assembly.\n#{e.message}")
    end

    def snap_selected(mode = 'auto')
      model = Sketchup.active_model
      items = controllable_selection(model)
      unless items.length == 2
        show_error('Per NGJIT duhet te selektosh saktesisht dy komponente ose grupe.')
        return
      end

      fixed = items[0]
      moving = items[1]
      unless same_editing_context?(fixed, moving, model)
        show_error('Komponentet duhet te jene ne te njejtin kontekst editimi.')
        return
      end

      model.start_operation('Component Controller - Ngjit Smart Parallel', true)
      parallelize_entity_to_reference!(moving, fixed)
      axes = reference_axes(fixed)
      chosen_mode = mode.to_s
      chosen_mode = closest_snap_mode(fixed, moving, axes) if chosen_mode == 'auto'
      delta = smart_snap_delta(fixed, moving, axes, chosen_mode)
      raise 'Nuk u gjet nje drejtim i vlefshem per ngjitje.' unless delta

      moving.transform!(Geom::Transformation.translation(delta))
      model.commit_operation
      update_dialog_state
    rescue StandardError => e
      model.abort_operation if model
      show_error("Nuk u realizua ngjitja SMART.\n#{e.message}")
    end

    def align_selected(mode)
      model = Sketchup.active_model
      items = controllable_selection(model)
      unless items.length == 2
        show_error('Per ALIGN duhet te selektosh dy komponente.')
        return
      end

      fixed = items[0]
      moving = items[1]
      fb = fixed.bounds
      mb = moving.bounds

      delta = case mode.to_s
              when 'left' then Geom::Vector3d.new(fb.min.x - mb.min.x, 0, 0)
              when 'right' then Geom::Vector3d.new(fb.max.x - mb.max.x, 0, 0)
              when 'center_x' then Geom::Vector3d.new(center(fb).x - center(mb).x, 0, 0)
              when 'front' then Geom::Vector3d.new(0, fb.min.y - mb.min.y, 0)
              when 'back' then Geom::Vector3d.new(0, fb.max.y - mb.max.y, 0)
              when 'center_y' then Geom::Vector3d.new(0, center(fb).y - center(mb).y, 0)
              when 'bottom' then Geom::Vector3d.new(0, 0, fb.min.z - mb.min.z)
              when 'top' then Geom::Vector3d.new(0, 0, fb.max.z - mb.max.z)
              when 'center_z' then Geom::Vector3d.new(0, 0, center(fb).z - center(mb).z)
              else return
              end

      model.start_operation('Component Controller - Align', true)
      moving.transform!(Geom::Transformation.translation(delta))
      model.commit_operation
      update_dialog_state
    rescue StandardError => e
      model.abort_operation if model
      show_error("Nuk u realizua rreshtimi.\n#{e.message}")
    end

    # -------------------------------------------------------------------------
    # CABINET CHAIN / SMART SEQUENCE
    # -------------------------------------------------------------------------

    def set_chain_start(direction = 'right', gap_mm = 0.0)
      items = controllable_selection
      if items.empty?
        show_error('Selekto korpusin e pare qe do te jete pika fillestare e vargut.')
        return
      end

      start = items.first
      @chain_start = start
      @chain_last = start
      @chain_direction = normalize_chain_direction(direction)
      @chain_gap_mm = [numeric_or_default(gap_mm, 0.0), 0.0].max
      @chain_auto_enabled = false
      @chain_members = { entity_key(start) => true }
      @chain_count = 1
      @chain_status = "Fillimi: #{entity_display_name(start)}"
      update_dialog_state
    end

    def set_auto_chain(direction, enabled_value, gap_mm = 0.0)
      enabled = !!enabled_value
      @chain_direction = normalize_chain_direction(direction)
      @chain_gap_mm = [numeric_or_default(gap_mm, @chain_gap_mm || 0.0), 0.0].max

      if enabled
        unless valid_chain_entity?(@chain_last)
          items = controllable_selection
          if items.empty?
            show_error('Selekto korpusin e pare, pastaj aktivizo AUTO VARG.')
            return
          end
          start = items.first
          @chain_start = start
          @chain_last = start
          @chain_members = { entity_key(start) => true }
          @chain_count = 1
        end
        @chain_auto_enabled = true
        @chain_status = "AUTO aktiv: #{direction_label(@chain_direction)}"
      else
        @chain_auto_enabled = false
        @chain_status = 'AUTO i ndalur; vargu ruhet.'
      end
      update_dialog_state
    end

    def place_next_selected(direction = nil, gap_mm = nil)
      model = Sketchup.active_model
      items = controllable_selection(model)
      dir = normalize_chain_direction(direction || @chain_direction || 'right')
      gap = [numeric_or_default(gap_mm, @chain_gap_mm || 0.0), 0.0].max

      fixed = nil
      moving = nil

      if valid_chain_entity?(@chain_last) && items.length == 1 && items.first != @chain_last
        fixed = @chain_last
        moving = items.first
      elsif items.length == 2
        fixed = items[0]
        moving = items[1]
        initialize_chain_from(fixed, dir, gap) unless valid_chain_entity?(@chain_last)
      else
        show_error('Per VENDOS TJETRIN: cakto korpusin 1 dhe selekto korpusin e ri, ose selekto 2 korpuse.')
        return
      end

      unless same_editing_context?(fixed, moving, model)
        show_error('Korpuset duhet te jene ne te njejtin kontekst editimi.')
        return
      end

      model.start_operation("Component Controller - Varg #{direction_label(dir)}", true)
      place_entity_after!(moving, fixed, dir, gap)
      model.commit_operation

      remember_chain_member(moving, dir, gap)
      update_dialog_state
    rescue StandardError => e
      model.abort_operation if model
      show_error("Nuk u vendos korpusi ne varg.\n#{e.message}")
    end

    def arrange_selected_sequence(direction = 'right', gap_mm = 0.0)
      model = Sketchup.active_model
      items = controllable_selection(model)
      unless items.length >= 2
        show_error('Per RENDIT ZGJEDHJEN selekto te pakten 2 korpuse. Korpusi i pare eshte referenca.')
        return
      end

      dir = normalize_chain_direction(direction)
      gap = [numeric_or_default(gap_mm, 0.0), 0.0].max
      fixed = items.first

      unless items.all? { |item| same_editing_context?(fixed, item, model) }
        show_error('Te gjitha korpuset duhet te jene ne te njejtin kontekst editimi.')
        return
      end

      model.start_operation('Component Controller - Rendit Vargun', true)
      previous = fixed
      items.drop(1).each do |moving|
        place_entity_after!(moving, previous, dir, gap)
        previous = moving
      end
      model.commit_operation

      @chain_start = fixed
      @chain_last = previous
      @chain_direction = dir
      @chain_gap_mm = gap
      @chain_auto_enabled = false
      @chain_members = {}
      items.each { |entity| @chain_members[entity_key(entity)] = true }
      @chain_count = items.length
      @chain_status = "U renditen #{items.length} korpuse #{direction_label(dir)}"
      update_dialog_state
    rescue StandardError => e
      model.abort_operation if model
      show_error("Nuk u realizua renditja e vargut.\n#{e.message}")
    end

    def maybe_auto_chain(entity)
      return unless @chain_auto_enabled
      return if @auto_chain_processing
      return unless controllable?(entity)
      return unless valid_chain_entity?(@chain_last)
      return if entity == @chain_last
      return if chain_member?(entity)

      model = Sketchup.active_model
      unless same_editing_context?(@chain_last, entity, model)
        @chain_status = 'AUTO: komponenti i ri nuk eshte ne te njejtin kontekst.'
        return
      end

      @auto_chain_processing = true
      model.start_operation('Component Controller - AUTO Varg', true)
      place_entity_after!(entity, @chain_last, @chain_direction, @chain_gap_mm)
      model.commit_operation
      remember_chain_member(entity, @chain_direction, @chain_gap_mm)
    rescue StandardError => e
      model.abort_operation if model
      @chain_status = "AUTO gabim: #{e.message}"
      puts "[#{PLUGIN_NAME}] AUTO chain error: #{e.message}"
    ensure
      @auto_chain_processing = false
    end

    def place_entity_after!(moving, fixed, direction, gap_mm)
      parallelize_entity_to_reference!(moving, fixed)
      axes = reference_axes(fixed)
      fi = projected_intervals(fixed, axes)
      mi = projected_intervals(moving, axes)
      gap = gap_mm.to_f.mm

      dx = dy = dz = 0.0
      case normalize_chain_direction(direction)
      when 'right'
        dx = fi[:x][1] + gap - mi[:x][0]
        dy = fi[:y][0] - mi[:y][0] # front me front
        dz = fi[:z][0] - mi[:z][0] # fund me fund
      when 'left'
        dx = fi[:x][0] - gap - mi[:x][1]
        dy = fi[:y][0] - mi[:y][0]
        dz = fi[:z][0] - mi[:z][0]
      when 'front'
        dy = fi[:y][0] - gap - mi[:y][1]
        dx = fi[:x][0] - mi[:x][0] # ana e majte ne nje vije
        dz = fi[:z][0] - mi[:z][0]
      when 'back'
        dy = fi[:y][1] + gap - mi[:y][0]
        dx = fi[:x][0] - mi[:x][0]
        dz = fi[:z][0] - mi[:z][0]
      when 'top'
        dz = fi[:z][1] + gap - mi[:z][0]
        dx = fi[:x][0] - mi[:x][0]
        dy = fi[:y][0] - mi[:y][0]
      when 'bottom'
        dz = fi[:z][0] - gap - mi[:z][1]
        dx = fi[:x][0] - mi[:x][0]
        dy = fi[:y][0] - mi[:y][0]
      end

      moving.transform!(Geom::Transformation.translation(vector_from_axes(axes, dx, dy, dz)))
    end

    def initialize_chain_from(entity, direction, gap)
      @chain_start = entity
      @chain_last = entity
      @chain_direction = direction
      @chain_gap_mm = gap
      @chain_auto_enabled = false
      @chain_members = { entity_key(entity) => true }
      @chain_count = 1
    end

    def remember_chain_member(entity, direction, gap)
      @chain_members ||= {}
      @chain_members[entity_key(entity)] = true
      @chain_last = entity
      @chain_direction = normalize_chain_direction(direction)
      @chain_gap_mm = gap.to_f
      @chain_count = @chain_members.length
      @chain_status = "Korpusi #{@chain_count} u vendos #{direction_label(@chain_direction)}"
    end

    def reset_chain(update_ui = true)
      @chain_start = nil
      @chain_last = nil
      @chain_direction = 'right'
      @chain_gap_mm = 0.0
      @chain_auto_enabled = false
      @chain_members = {}
      @chain_count = 0
      @chain_status = 'Vargu nuk eshte nisur.'
      update_dialog_state if update_ui
    end

    def chain_member?(entity)
      @chain_members && @chain_members.key?(entity_key(entity))
    end

    def entity_key(entity)
      if entity.respond_to?(:persistent_id)
        entity.persistent_id
      else
        entity.object_id
      end
    rescue StandardError
      entity.object_id
    end

    def valid_chain_entity?(entity)
      entity && entity.respond_to?(:valid?) && entity.valid? && controllable?(entity)
    rescue StandardError
      false
    end

    def normalize_chain_direction(direction)
      value = direction.to_s
      %w[left right front back top bottom].include?(value) ? value : 'right'
    end

    def direction_label(direction)
      {
        'left' => 'MAJTAS',
        'right' => 'DJATHTAS',
        'front' => 'PARA',
        'back' => 'MBRAPA',
        'top' => 'LART',
        'bottom' => 'POSHTE'
      }[normalize_chain_direction(direction)]
    end

    # -------------------------------------------------------------------------
    # GEOMETRY HELPERS
    # -------------------------------------------------------------------------

    # Komponenti 2 merr orientimin e komponentit 1, pa ia ndryshuar shkallen.
    def parallelize_entity_to_reference!(moving, fixed)
      mt = moving.transformation
      ft = fixed.transformation
      old_center = exact_world_center(moving)

      sx = mt.xaxis.length
      sy = mt.yaxis.length
      sz = mt.zaxis.length
      epsilon = 1.0e-9
      raise 'Transformim i pavlefshem: scale X/Y/Z eshte zero.' if [sx, sy, sz].any? { |v| v <= epsilon }

      fx = unit_vector(ft.xaxis)
      fy = unit_vector(ft.yaxis)
      fz = unit_vector(ft.zaxis)

      handedness = mt.xaxis.cross(mt.yaxis).dot(mt.zaxis)
      tx = handedness < 0 ? reverse_vector(fx) : fx
      ty = fy
      tz = fz

      target = Geom::Transformation.axes(
        mt.origin,
        scaled_vector(tx, sx),
        scaled_vector(ty, sy),
        scaled_vector(tz, sz)
      )

      moving.transformation = target
      new_center = exact_world_center(moving)
      correction = old_center - new_center
      moving.transform!(Geom::Transformation.translation(correction))
    end

    def same_editing_context?(a, b, model)
      return false unless a && b && model
      a.parent == b.parent && a.parent == model.active_entities.parent
    end

    def reference_axes(entity)
      t = entity.transformation
      { x: unit_vector(t.xaxis), y: unit_vector(t.yaxis), z: unit_vector(t.zaxis) }
    end

    def smart_snap_delta(fixed, moving, axes, mode)
      fi = projected_intervals(fixed, axes)
      mi = projected_intervals(moving, axes)
      dx = dy = dz = 0.0

      case mode
      when 'left'
        dx = fi[:x][0] - mi[:x][1]
        dy = fi[:y][0] - mi[:y][0]
        dz = fi[:z][0] - mi[:z][0]
      when 'right'
        dx = fi[:x][1] - mi[:x][0]
        dy = fi[:y][0] - mi[:y][0]
        dz = fi[:z][0] - mi[:z][0]
      when 'front'
        dy = fi[:y][0] - mi[:y][1]
      when 'back'
        dy = fi[:y][1] - mi[:y][0]
      when 'bottom'
        dz = fi[:z][0] - mi[:z][1]
      when 'top'
        dz = fi[:z][1] - mi[:z][0]
      else
        return nil
      end

      vector_from_axes(axes, dx, dy, dz)
    end

    def closest_snap_mode(fixed, moving, axes)
      fi = projected_intervals(fixed, axes)
      mi = projected_intervals(moving, axes)
      candidates = {
        'left' => (fi[:x][0] - mi[:x][1]).abs,
        'right' => (fi[:x][1] - mi[:x][0]).abs,
        'front' => (fi[:y][0] - mi[:y][1]).abs,
        'back' => (fi[:y][1] - mi[:y][0]).abs,
        'bottom' => (fi[:z][0] - mi[:z][1]).abs,
        'top' => (fi[:z][1] - mi[:z][0]).abs
      }
      candidates.min_by { |_name, distance| distance }.first
    end

    def projected_intervals(entity, axes)
      points = exact_world_corners(entity)
      {
        x: projection_interval(points, axes[:x]),
        y: projection_interval(points, axes[:y]),
        z: projection_interval(points, axes[:z])
      }
    end

    def projection_interval(points, axis)
      values = points.map { |point| point_projection(point, axis) }
      [values.min, values.max]
    end

    def point_projection(point, axis)
      point.x * axis.x + point.y * axis.y + point.z * axis.z
    end

    def exact_world_corners(entity)
      bounds = local_bounds_for(entity)
      tr = entity.transformation
      (0..7).map { |index| bounds.corner(index).transform(tr) }
    end

    def exact_world_center(entity)
      points = exact_world_corners(entity)
      xs = points.map(&:x)
      ys = points.map(&:y)
      zs = points.map(&:z)
      Geom::Point3d.new((xs.min + xs.max) / 2.0, (ys.min + ys.max) / 2.0, (zs.min + zs.max) / 2.0)
    end

    def local_bounds_for(entity)
      if entity.respond_to?(:definition) && entity.definition
        entity.definition.bounds
      elsif entity.respond_to?(:local_bounds)
        entity.local_bounds
      else
        entity.bounds
      end
    end

    def unit_vector(vector)
      length = vector.length
      raise 'Aks i pavlefshem me gjatesi zero.' if length <= 1.0e-9
      Geom::Vector3d.new(vector.x / length, vector.y / length, vector.z / length)
    end

    def reverse_vector(vector)
      Geom::Vector3d.new(-vector.x, -vector.y, -vector.z)
    end

    def scaled_vector(vector, scale)
      Geom::Vector3d.new(vector.x * scale, vector.y * scale, vector.z * scale)
    end

    def vector_from_axes(axes, dx, dy, dz)
      Geom::Vector3d.new(
        axes[:x].x * dx + axes[:y].x * dy + axes[:z].x * dz,
        axes[:x].y * dx + axes[:y].y * dy + axes[:z].y * dz,
        axes[:x].z * dx + axes[:y].z * dy + axes[:z].z * dz
      )
    end

    # -------------------------------------------------------------------------
    # UI / GENERAL HELPERS
    # -------------------------------------------------------------------------

    def center(bounds)
      Geom::Point3d.new(
        (bounds.min.x + bounds.max.x) / 2.0,
        (bounds.min.y + bounds.max.y) / 2.0,
        (bounds.min.z + bounds.max.z) / 2.0
      )
    end

    def single_selected_entity
      items = controllable_selection
      if items.length != 1
        show_error('Ky kontroll funksionon kur eshte zgjedhur vetem nje komponent.')
        return nil
      end
      items.first
    end

    def numeric_or_default(value, default)
      number = Float(value)
      number.finite? ? number : default
    rescue ArgumentError, TypeError
      default
    end

    def update_dialog_state
      return unless @dialog && @dialog.visible?

      items = controllable_selection
      return close_dialog if items.empty? || items.length > MAX_SELECTION

      state = {
        version: VERSION,
        count: items.length,
        entities: items.map { |entity| entity_info(entity) },
        can_join: items.length == 2,
        chain: chain_state
      }
      @dialog.execute_script("window.ACC && window.ACC.updateState(#{JSON.generate(state)});")
    rescue StandardError => e
      puts "[#{PLUGIN_NAME}] UI update error: #{e.message}"
    end

    def chain_state
      {
        started: valid_chain_entity?(@chain_start),
        auto: !!@chain_auto_enabled,
        direction: @chain_direction || 'right',
        gap_mm: @chain_gap_mm || 0.0,
        count: @chain_count || 0,
        start_name: valid_chain_entity?(@chain_start) ? entity_display_name(@chain_start) : '',
        last_name: valid_chain_entity?(@chain_last) ? entity_display_name(@chain_last) : '',
        status: @chain_status || 'Vargu nuk eshte nisur.'
      }
    end

    def entity_info(entity)
      bounds = entity.bounds
      origin = entity.transformation.origin
      {
        name: entity_display_name(entity),
        type: entity.is_a?(Sketchup::Group) ? 'Group' : 'Component',
        width_mm: mm(bounds.width),
        depth_mm: mm(bounds.depth),
        height_mm: mm(bounds.height),
        x_mm: mm(origin.x),
        y_mm: mm(origin.y),
        z_mm: mm(origin.z)
      }
    end

    def entity_display_name(entity)
      if entity.is_a?(Sketchup::Group)
        name = entity.name.to_s.strip
        return name unless name.empty?
        'Group'
      else
        name = entity.name.to_s.strip
        return name unless name.empty?
        definition_name = entity.definition.name.to_s.strip
        return definition_name unless definition_name.empty?
        'Component'
      end
    end

    def mm(length)
      (length.to_f * 25.4).round(1)
    end

    def show_error(message)
      UI.messagebox(message)
    end

    unless file_loaded?(__FILE__)
      install
      file_loaded(__FILE__)
    end
  end
end
