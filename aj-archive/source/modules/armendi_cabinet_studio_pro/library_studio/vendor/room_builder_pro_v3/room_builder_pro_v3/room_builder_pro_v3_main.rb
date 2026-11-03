# frozen_string_literal: true
require 'sketchup.rb'
require 'json'

module AJE
module RoomBuilderProV3

SETTINGS_DICT = "AJE_RBP_SETTINGS"
ROOM_DICT     = "AJE_RoomBuilder"

def self.model; Sketchup.active_model; end

# ------------------ Settings: Units ------------------
def self.get_units_key
  model.get_attribute(SETTINGS_DICT, "units", "mm").to_s.downcase
end
def self.set_units_key(key)
  key = key.to_s.downcase
  key = "in" if key == "inch"
  key = "mm" unless ["mm","cm","m","in"].include?(key)
  model.set_attribute(SETTINGS_DICT, "units", key)
end
def self.units_title
  k = get_units_key
  return "inch" if k == "in"
  k
end

# ------------------ Helpers ------------------
def self.is_yes?(v)
  s = v.to_s.strip.downcase
  %w[po yes y true 1].include?(s)
end

def self.is_inside?(v)
  s = v.to_s.strip.downcase
  s.include?("brenda") || s.include?("inside")
end


def self.length_from_user(val)
  k = get_units_key
  return 0.mm if val.nil?
  if val.is_a?(Numeric)
    n = val.to_f
    return n.mm if k == "mm"
    return n.cm if k == "cm"
    return n.m  if k == "m"
    return n.inch if k == "in"
    return n.mm
  end
  s = val.to_s.strip
  begin
    parsed = Sketchup.parse_length(s)
    return parsed if parsed && parsed.to_f > 0.0
  rescue Exception
  end
  n = s.gsub(",", ".").to_f
  return n.mm if k == "mm"
  return n.cm if k == "cm"
  return n.m  if k == "m"
  return n.inch if k == "in"
  n.mm
end

# ------------------ Settings: Language ------------------
def self.get_lang_key
  model.get_attribute(SETTINGS_DICT, "lang", "sq").to_s.downcase
end
def self.set_lang_key(key)
  key = key.to_s.downcase
  key = "en" unless ["sq","en"].include?(key)
  model.set_attribute(SETTINGS_DICT, "lang", key)
end

def self.t(key)
  lang = get_lang_key
  k = key.to_s
  sq = {
    "thk_label"=>"Trashësia e murit (T)",
    "hei_label"=>"Lartësia (H)",
    "wid_label"=>"Gjerësia (W)",
    "len_label"=>"Gjatësia (L)",
    "settings"=>"Settings",
    "language"=>"Gjuha",
    "units"=>"Njësitë",
    "saved"=>"U ruajt.",
    "toolbar"=>"ROOM BUILDER PRO",
    "create_room"=>"Krijo Dhomë",
    "openings"=>"Hapje Derë/Dritare",
    "edit_room"=>"Redakto Dhomë",
    "pick_wall"=>"Zgjidh (Select) murin (Wall_XX) ose Face të murit dhe provo prap.",
    "open_title"=>"Hapje Derë/Dritare",
    "door"=>"Derë",
    "window"=>"Dritare",
    "width"=>"Gjerësia",
    "height"=>"Lartësia",
    "sill"=>"Lartësia nga dyshemeja",
    "placement"=>"Vendosja",
    "click"=>"Me klikim",
    "center"=>"Qendër",
    "dist_left"=>"Majtas + Distancë",
    "dist_right"=>"Djathtas + Distancë",
    "dist"=>"Distanca",
    "click_face"=>"Kliko faqen VERTIKALE të murit (jo kapakun sipër).",
    "no_face"=>"Nuk u krijua face për hapje.",
    "pick_room"=>"Zgjidh AJE_Room (Group) për redaktim.",
    "outside"=>"Jashtë",
    "inside"=>"Brenda",
    "dims_mode"=>"Dimensionet janë (Jashtë/Brenda)",
    "floor_q"=>"Dysheme? (Po/Jo)",
    "ceiling_q"=>"Tavan? (Po/Jo)",
    "floor_thk"=>"Trashësia dyshemesë",
    "ceiling_thk"=>"Trashësia tavanit",
    "offset"=>"Offset",
    "slab_from"=>"Slab nga (Jashtë/Brenda)",
    "shape_label"=>"Forma",
    "shape_rect"=>"Drejtkëndore",
    "shape_segments"=>"Segmente (L,kënd)",
    "segments_label"=>"Lista e mureve (L,kënd)",
    "segments_hint"=>"p.sh: 4000,0; 2000,90; 3000,-90; ...",
    "seg_table_title"=>"Muret me Segmente",
    "seg_col_wall"=>"Mur",
    "seg_col_len"=>"Gjatësia",
    "seg_col_ang"=>"Këndi (°)",
    "seg_add"=>"Shto Mur",
    "seg_remove"=>"Fshi të fundit",
    "seg_ok"=>"OK",
    "seg_cancel"=>"Anulo",
    "seg_preview"=>"Preview",
    "seg_help"=>"Shkruaj gjatësinë dhe këndin global për çdo mur.",


  }
  en = {
    "settings"=>"Settings",
    "language"=>"Language",
    "units"=>"Units",
    "saved"=>"Saved.",
    "toolbar"=>"ROOM BUILDER PRO",
    "create_room"=>"Create Room",
    "openings"=>"Door/Window Opening",
    "edit_room"=>"Edit Room",
    "pick_wall"=>"Select the wall (Wall_XX) or a wall Face and try again.",
    "open_title"=>"Door/Window Opening",
    "door"=>"Door",
    "window"=>"Window",
    "width"=>"Width",
    "height"=>"Height",
    "sill"=>"Sill height",
    "placement"=>"Placement",
    "click"=>"Click on wall",
    "center"=>"Center",
    "dist_left"=>"Left + Distance",
    "dist_right"=>"Right + Distance",
    "dist"=>"Distance",
    "click_face"=>"Click the VERTICAL wall face (not the top cap).",
    "no_face"=>"Could not create opening face.",
    "pick_room"=>"Select an AJE_Room (Group) to edit.",
    "outside"=>"Outside",
    "inside"=>"Inside",
    "dims_mode"=>"Dimensions are (Outside/Inside)",
    "floor_q"=>"Floor? (Yes/No)",
    "ceiling_q"=>"Ceiling? (Yes/No)",
    "floor_thk"=>"Floor thickness",
    "ceiling_thk"=>"Ceiling thickness",
    "offset"=>"Offset",
    "slab_from"=>"Slab footprint (Outside/Inside)",
    "shape_label"=>"Shape",
    "shape_rect"=>"Rectangular",
    "shape_segments"=>"Segments (L,angle)",
    "segments_label"=>"Wall list (L,angle)",
    "segments_hint"=>"e.g.: 4000,0; 2000,90; 3000,-90; ...",
    "seg_table_title"=>"Segment Walls",
    "seg_col_wall"=>"Wall",
    "seg_col_len"=>"Length",
    "seg_col_ang"=>"Angle (°)",
    "seg_add"=>"Add Wall",
    "seg_remove"=>"Remove last",
    "seg_ok"=>"OK",
    "seg_cancel"=>"Cancel",
    "seg_preview"=>"Preview",
    "seg_help"=>"Enter length and global angle for each wall.",


  }
  d = (lang == "en") ? en : sq
  d[k] || k
end

def self.ui_settings
  prompts = [t("language")+" (sq/en)", t("units")+" (mm/cm/m/inch)"]
  defaults = [get_lang_key, units_title]
  lists = ["sq|en", "mm|cm|m|inch"]
  input = UI.inputbox(prompts, defaults, lists, "ROOM BUILDER PRO – " + t("settings"))
  return unless input
  lang, un = input
  set_lang_key(lang)
  set_units_key(un)
  create_toolbar(true)
  UI.messagebox(t("saved"))
end

# ------------------ Helpers ------------------
def self.ensure_tag(model, name)
  layers = model.layers
  layers.add(name) unless layers[name]
  layers[name]
end

def self.wall_instance?(obj)
  return false if obj.nil?
  return false unless (obj.is_a?(Sketchup::Group) || obj.is_a?(Sketchup::ComponentInstance))
  return true if obj.get_attribute(ROOM_DICT, "type", "") == "wall"
  obj.name.to_s.start_with?("Wall_")
end

def self.wall_from_face(face)
  return nil unless face.is_a?(Sketchup::Face)
  ents = face.parent
  parent = ents.respond_to?(:parent) ? ents.parent : nil
  return parent if wall_instance?(parent)
  nil
rescue
  nil
end

def self.wall_from_selection
  sel = model.selection
  return nil if sel.empty?
  sel.each do |e|
    return e if wall_instance?(e)
    if e.is_a?(Sketchup::Face)
      w = wall_from_face(e)
      return w if w
    end
  end
  nil
end

def self.project_scalar(p, n)
  p.x * n.x + p.y * n.y + p.z * n.z
end

def self.thickness_along_normal_by_bounds(wall, n_local)
  bb = wall.bounds
  corners = [
    Geom::Point3d.new(bb.min.x, bb.min.y, bb.min.z),
    Geom::Point3d.new(bb.max.x, bb.min.y, bb.min.z),
    Geom::Point3d.new(bb.min.x, bb.max.y, bb.min.z),
    Geom::Point3d.new(bb.max.x, bb.max.y, bb.min.z),
    Geom::Point3d.new(bb.min.x, bb.min.y, bb.max.z),
    Geom::Point3d.new(bb.max.x, bb.min.y, bb.max.z),
    Geom::Point3d.new(bb.min.x, bb.max.y, bb.max.z),
    Geom::Point3d.new(bb.max.x, bb.max.y, bb.max.z)
  ]
  vals = corners.map { |p| project_scalar(p, n_local) }
  (vals.max - vals.min).abs
end

def self.wall_faces(wall)
  if wall.is_a?(Sketchup::Group)
    entities_for(wall).grep(Sketchup::Face)
  elsif wall.is_a?(Sketchup::ComponentInstance)
    wall.definition.entities.grep(Sketchup::Face)
  else
    []
  end
end

def self.face_and_hitpoint_in_wall_by_ray(wall, ray_world)
  return [nil, nil] unless wall_instance?(wall)
  o_w, d_w = ray_world
  return [nil, nil] unless o_w && d_w
  tr_inv = wall.transformation.inverse
  o = o_w.transform(tr_inv)
  d = Geom::Vector3d.new(d_w.x, d_w.y, d_w.z)
  d = d.transform(tr_inv)
  d.normalize! rescue nil
  line = [o, d]
  best_face = nil
  best_ip   = nil
  best_dist = nil
  wall_faces(wall).each do |f|
    n = f.normal
    next if n.parallel?(Z_AXIS)
    ip = Geom.intersect_line_plane(line, f.plane)
    next unless ip.is_a?(Geom::Point3d)
    v = ip - o
    next if v.dot(d) <= 1e-6
    cls = f.classify_point(ip)
    next unless (cls == Sketchup::Face::PointInside || cls == Sketchup::Face::PointOnEdge)
    dist = v.length
    if best_dist.nil? || dist < best_dist
      best_dist = dist
      best_face = f
      best_ip = ip
    end
  end
  [best_face, best_ip]
rescue
  [nil, nil]
end

def self.vec3(x,y,z); Geom::Vector3d.new(x.to_f, y.to_f, z.to_f); end
def self.axes_for_face(face)
  n0 = face.normal
  n = vec3(n0.x, n0.y, n0.z)
  n.normalize! rescue nil
  u = vec3(n.y, -n.x, 0)
  u = vec3(1,0,0) if u.length < 0.001
  u.normalize! rescue nil
  v = vec3(0,0,1)
  [u, v, n]
end

def self.point_from_axes(center, u, du, v, dv)
  cx = center.x.to_f; cy = center.y.to_f; cz = center.z.to_f
  ux = u.x.to_f; uy = u.y.to_f; uz = u.z.to_f
  vx = v.x.to_f; vy = v.y.to_f; vz = v.z.to_f
  Geom::Point3d.new(
    cx + ux*du.to_f + vx*dv.to_f,
    cy + uy*du.to_f + vy*dv.to_f,
    cz + uz*du.to_f + vz*dv.to_f
  )
end

def self.base_segment_on_face(face)
  verts = face.outer_loop.vertices.map(&:position)
  zmin = verts.map(&:z).min
  cand = verts.select { |p| (p.z - zmin).abs < 0.001.mm }
  if cand.length >= 2
    best = [cand[0], cand[1]]
    best_d = -1.0
    cand.each_with_index do |a,i|
      cand.each_with_index do |b,j|
        next if j <= i
        d = a.distance(b)
        if d > best_d
          best_d = d
          best = [a,b]
        end
      end
    end
    return [best[0], best[1], zmin]
  end
  bb = face.bounds
  p1 = Geom::Point3d.new(bb.min.x, bb.min.y, zmin)
  p2 = Geom::Point3d.new(bb.max.x, bb.min.y, zmin)
  [p1, p2, zmin]
end

def self.point_plus_vec(pt, vec, dist)
  Geom::Point3d.new(
    pt.x.to_f + vec.x.to_f*dist.to_f,
    pt.y.to_f + vec.y.to_f*dist.to_f,
    pt.z.to_f + vec.z.to_f*dist.to_f
  )
end

# ------------------ Room (RECT) ------------------
def self.create_room(length_v, width_v, height_v, wall_thickness_v,
                     make_floor=true, make_ceiling=true,
                     floor_thickness_v=50, ceiling_thickness_v=50,
                     slab_offset_v=0, slab_footprint="Jashtë", dim_mode="Jashtë",
                     floor_mode="under")
  m = model
  ents = m.active_entities
  m.start_operation("Room Builder Pro", true)

  tag_walls   = ensure_tag(m, "AJE_Walls")
  tag_floor   = ensure_tag(m, "AJE_Floor")
  tag_ceiling = ensure_tag(m, "AJE_Ceiling")

  room = ents.add_group
  room.name  = "AJE_Room"
  room.layer = tag_walls
  room.set_attribute(ROOM_DICT, "version", "3.0.0-build4.8")
  room.set_attribute(ROOM_DICT, "shape", "RECT")

  tlen = length_from_user(wall_thickness_v)
  hlen = length_from_user(height_v)
  l_in = length_from_user(length_v)
  w_in = length_from_user(width_v)

  l_outer = (is_inside?(dim_mode)) ? (l_in + 2.0*tlen) : l_in
  w_outer = (is_inside?(dim_mode)) ? (w_in + 2.0*tlen) : w_in

  room.set_attribute(ROOM_DICT, "dim_mode", dim_mode.to_s)
  room.set_attribute(ROOM_DICT, "L", length_v)
  room.set_attribute(ROOM_DICT, "W", width_v)
  room.set_attribute(ROOM_DICT, "H", height_v)
  room.set_attribute(ROOM_DICT, "T", wall_thickness_v)
  room.set_attribute(ROOM_DICT, "make_floor", make_floor)
  room.set_attribute(ROOM_DICT, "make_ceiling", make_ceiling)
  room.set_attribute(ROOM_DICT, "floor_t", floor_thickness_v)
  room.set_attribute(ROOM_DICT, "ceiling_t", ceiling_thickness_v)
  room.set_attribute(ROOM_DICT, "slab_off", slab_offset_v)
  room.set_attribute(ROOM_DICT, "slab_from", slab_footprint.to_s)

  floor_t   = length_from_user(floor_thickness_v)
  ceiling_t = length_from_user(ceiling_thickness_v)
  slab_off  = length_from_user(slab_offset_v)

  outer = [Geom::Point3d.new(0,0,0), Geom::Point3d.new(l_outer,0,0), Geom::Point3d.new(l_outer,w_outer,0), Geom::Point3d.new(0,w_outer,0)]
  inner = [Geom::Point3d.new(tlen,tlen,0), Geom::Point3d.new(l_outer-tlen,tlen,0), Geom::Point3d.new(l_outer-tlen,w_outer-tlen,0), Geom::Point3d.new(tlen,w_outer-tlen,0)]

  4.times do |i2|
    p1,p2,p3,p4 = outer[i2], outer[(i2+1)%4], inner[(i2+1)%4], inner[i2]
    wall = entities_for(room).add_group
    wall.name = "Wall_#{format('%02d', i2+1)}"
    wall.layer = tag_walls
    wall.set_attribute(ROOM_DICT, "type", "wall")
    f = entities_for(wall).add_face(p1,p2,p3,p4)
    f.reverse! if f.normal.z < 0
    f.pushpull(hlen)
  end

  slab_poly = (is_inside?(slab_footprint)) ? inner : outer
  if make_floor
    g = entities_for(room).add_group
    g.name="Floor"; g.layer=tag_floor

    mode = floor_mode.to_s.downcase
    if mode.include?("nën") || mode.include?("under")
      zf = slab_off - floor_t
      pts = outer.map { |p| Geom::Point3d.new(p.x, p.y, zf) }
      f = g.entities.add_face(pts)
      if f
        f.reverse! if f.normal.z < 0
        f.pushpull(floor_t)
      end
    else
      pts = outer.map { |p| Geom::Point3d.new(p.x, p.y, slab_off) }
      f = g.entities.add_face(pts)
      if f
        f.reverse! if f.normal.z > 0
        f.pushpull(-floor_t)
      end
    end
  end

  if make_ceiling
    g = entities_for(room).add_group
    g.name="Ceiling"; g.layer=tag_ceiling
    z = hlen + slab_off
    pts = slab_poly.map { |p| Geom::Point3d.new(p.x,p.y,z) }
    f = g.entities.add_face(pts)
    if f
      f.reverse! if f.normal.z < 0
      f.pushpull(ceiling_t)
    end
  end

  m.commit_operation
end

def self.ui_create_room
  u = units_title
  out = t("outside")
  inn = t("inside")
  yn_yes = (get_lang_key == "en") ? "Yes" : "Po"
  yn_no  = (get_lang_key == "en") ? "No"  : "Jo"
  shape_rect = t("shape_rect")
  shape_seg  = t("shape_segments")
  input = UI.inputbox(
    [t("dims_mode"),
     t("shape_label"),
     t("len_label") + " (#{u})", t("wid_label") + " (#{u})", t("hei_label") + " (#{u})", t("thk_label") + " (#{u})",
     t("segments_label"),
     t("floor_q"), t("ceiling_q"),
     "#{t('floor_thk')} (#{u})", "#{t('ceiling_thk')} (#{u})",
     "#{t('offset')} (#{u})",
     t("slab_from")],
    [out, shape_rect, 5000, 4000, 2800, 200, t("segments_hint"), yn_yes, yn_yes, 50, 50, 0, out],
    ["#{out}|#{inn}", "#{shape_rect}|#{shape_seg}", "", "", "", "", "", "#{yn_yes}|#{yn_no}", "#{yn_yes}|#{yn_no}", "", "", "", "#{out}|#{inn}"],
    "ROOM BUILDER PRO"
  )
  return unless input
  dim_mode, shape, l, w, h, tt, segs, fl, ce, floor_t, ceil_t, slab_off, slab_from = input

  if shape.to_s.strip == shape_seg
    segs2 = ui_segments_table(segs)
    return unless segs2 && segs2.to_s.strip.size > 0
    create_room_segments(segs2, h, tt, is_yes?(fl), is_yes?(ce), floor_t, ceil_t, slab_off, slab_from, dim_mode)
  else
    create_room(l, w, h, tt, is_yes?(fl), is_yes?(ce), floor_t, ceil_t, slab_off, slab_from, dim_mode)
  end
end



# ------------------ Segments Table (Premium UI) ------------------
def self.ui_segments_table(initial_str="")
  u = units_title
  title = t("seg_table_title")
  # Build initial rows from string "L,ang; L,ang"
  rows = []
  initial_str.to_s.split(/[\n;]+/).map(&:strip).reject(&:empty?).each do |it|
    it = it.split("=",2).last.strip if it.include?("=")
    a = it.split(",",2).map(&:strip)
    next if a.empty?
    rows << [a[0].to_s, (a[1]||"0").to_s]
  end
  rows = [["4000","0"], ["2000","90"], ["3000","0"]] if rows.empty?

  html = <<~HTML
  <!doctype html>
  <html>
  <head>
    <meta charset="utf-8"/>
    <style>
      body{font-family:Arial, sans-serif; margin:14px;}
      h2{margin:0 0 6px 0; font-size:16px;}
      .help{color:#555; margin:0 0 10px 0; font-size:12px;}
      table{border-collapse:collapse; width:100%;}
      th,td{border:1px solid #ddd; padding:6px; font-size:12px;}
      th{background:#f3f3f3; text-align:left;}
      input{width:100%; box-sizing:border-box; padding:4px;}
      .btns{margin-top:10px; display:flex; gap:8px; flex-wrap:wrap;}
      button{padding:7px 10px; cursor:pointer;}
      .right{margin-left:auto; display:flex; gap:8px;}
    </style>
  </head>
  <body>
    <h2>#{title}</h2>
    <div class="help">#{t("seg_help")} (#{u})</div>

    <table id="tbl">
      <thead>
        <tr>
          <th style="width:60px">#</th>
          <th>#{t("seg_col_len")} (#{u})</th>
          <th>#{t("seg_col_ang")}</th>
        </tr>
      </thead>
      <tbody></tbody>
    </table>

    <div class="btns">
      <button onclick="addRow()">#{t("seg_add")}</button>
      <button onclick="removeLast()">#{t("seg_remove")}</button>
      <div class="right">
        <button onclick="cancel()">#{t("seg_cancel")}</button>
        <button onclick="apply()">#{t("seg_ok")}</button>
      </div>
    </div>

    <script>
      const initialRows = #{rows.to_json};

      function render(){
        const tb = document.querySelector("#tbl tbody");
        tb.innerHTML = "";
        initialRows.forEach((r, idx) => {
          const tr = document.createElement("tr");
          tr.innerHTML = `
            <td>${idx+1}</td>
            <td><input data-k="len" value="${r[0]}"/></td>
            <td><input data-k="ang" value="${r[1]}"/></td>
          `;
          tb.appendChild(tr);
        });
      }

      function addRow(){
        initialRows.push(["1000","0"]);
        render();
      }

      function removeLast(){
        if(initialRows.length>1){ initialRows.pop(); render(); }
      }

      function collect(){
        const rows = [];
        document.querySelectorAll("#tbl tbody tr").forEach(tr=>{
          const len = tr.querySelector('input[data-k="len"]').value.trim();
          const ang = tr.querySelector('input[data-k="ang"]').value.trim();
          rows.push([len, ang]);
        });
        return rows;
      }

      function apply(){
        const rows = collect();
        window.sketchup.apply(JSON.stringify(rows));
      }

      function cancel(){
        window.sketchup.cancel("1");
      }

      render();
    </script>
  </body>
  </html>
  HTML

  dlg = UI::HtmlDialog.new(
    dialog_title: title,
    preferences_key: "AJE_RBP_SEGMENTS_TABLE",
    resizable: true,
    width: 520,
    height: 420,
    style: UI::HtmlDialog::STYLE_DIALOG
  )

  result_rows = nil
  dlg.add_action_callback("apply") do |_d, payload|
    begin
      result_rows = JSON.parse(payload.to_s)
    rescue
      result_rows = nil
    end
    dlg.close
  end
  dlg.add_action_callback("cancel") do |_d, _|
    result_rows = nil
    dlg.close
  end

  dlg.set_html(html)
  dlg.show_modal

  return nil unless result_rows && result_rows.is_a?(Array) && !result_rows.empty?

  # Convert to segments string "L,ang; ..."
  parts = result_rows.map do |r|
    l = (r[0] || "").to_s.strip
    a = (r[1] || "0").to_s.strip
    next nil if l.empty?
    "#{l},#{a}"
  end.compact
  parts.join("; ")
end


# ------------------ Openings ------------------
def self.activate_opening_tool
  wall = wall_from_selection
  unless wall
    UI.messagebox(t("pick_wall"))
    return
  end
  u = units_title
  input = UI.inputbox(
    [t("open_title")+": "+t("door")+"/"+t("window"),
     "#{t('width')} (#{u})","#{t('height')} (#{u})","#{t('sill')} (#{u})",
     "#{t('placement')}",
     "#{t('dist')} (#{u})"],
    [t("door"), 900, 2100, 0, t("click"), 1000],
    ["#{t('door')}|#{t('window')}", "", "", "", "#{t('click')}|#{t('center')}|#{t('dist_left')}|#{t('dist_right')}", ""],
    "ROOM BUILDER PRO"
  )
  return unless input
  type, w_v, h_v, sill_v, placement, dist_v = input
  settings = {"type"=>type.to_s,"w"=>w_v,"h"=>h_v,"sill"=>sill_v,"placement"=>placement.to_s,"dist"=>dist_v, "wall_pid"=>wall.persistent_id}
  model.select_tool(OpeningTool.new(settings))
end

class OpeningTool
  def initialize(settings); @s=settings; @ghost=nil; end
  def wall_from_pid; Sketchup.active_model.find_entity_by_persistent_id(@s["wall_pid"]) rescue nil; end

  def onMouseMove(flags, x, y, view)
    wall = wall_from_pid
    @ghost = nil
    if wall
      face, hit = AJE::RoomBuilderProV3.face_and_hitpoint_in_wall_by_ray(wall, view.pickray(x,y))
      @ghost = build_preview_world(wall, face, hit) if face && hit
    end
    view.invalidate
  end

  def draw(view)
    return unless @ghost && @ghost.length == 4
    view.drawing_color = "black"
    view.draw(GL_LINE_LOOP, @ghost + [@ghost[0]])
  end

  def onLButtonDown(flags, x, y, view)
    wall = wall_from_pid
    unless wall
      UI.messagebox(AJE::RoomBuilderProV3.t("pick_wall"))
      return
    end
    face, hit = AJE::RoomBuilderProV3.face_and_hitpoint_in_wall_by_ray(wall, view.pickray(x,y))
    unless face && hit
      UI.messagebox(AJE::RoomBuilderProV3.t("click_face"))
      return
    end
    create_opening(wall, face, hit)
    view.invalidate
  end

  def build_preview_world(wall, face, hit_local)
    u, v, n = AJE::RoomBuilderProV3.axes_for_face(face)
    p_start, p_end, z_base = AJE::RoomBuilderProV3.base_segment_on_face(face)

    du0 = p_start.x*u.x + p_start.y*u.y + p_start.z*u.z
    du1 = p_end.x*u.x + p_end.y*u.y + p_end.z*u.z
    if du1 < du0
      p_start, p_end = p_end, p_start
    end

    w = AJE::RoomBuilderProV3.length_from_user(@s["w"])
    h = AJE::RoomBuilderProV3.length_from_user(@s["h"])
    sill = AJE::RoomBuilderProV3.length_from_user(@s["sill"])
    dist = AJE::RoomBuilderProV3.length_from_user(@s["dist"])

    placement = @s["placement"].to_s
    if placement == AJE::RoomBuilderProV3.t("center")
      mid = Geom::Point3d.new((p_start.x+p_end.x)*0.5, (p_start.y+p_end.y)*0.5, z_base)
      center = Geom::Point3d.new(mid.x, mid.y, z_base + sill + h*0.5)
    elsif placement == AJE::RoomBuilderProV3.t("dist_left")
      base = AJE::RoomBuilderProV3.point_plus_vec(p_start, u, dist)
      center = Geom::Point3d.new(base.x, base.y, z_base + sill + h*0.5)
    elsif placement == AJE::RoomBuilderProV3.t("dist_right")
      base = AJE::RoomBuilderProV3.point_plus_vec(p_end, u, -dist)
      center = Geom::Point3d.new(base.x, base.y, z_base + sill + h*0.5)
    else
      center = Geom::Point3d.new(hit_local.x, hit_local.y, z_base + sill + h*0.5)
    end

    hw = w.to_f*0.5
    hh = h.to_f*0.5
    p1 = AJE::RoomBuilderProV3.point_from_axes(center, u, -hw, v, -hh)
    p2 = AJE::RoomBuilderProV3.point_from_axes(center, u,  hw, v, -hh)
    p3 = AJE::RoomBuilderProV3.point_from_axes(center, u,  hw, v,  hh)
    p4 = AJE::RoomBuilderProV3.point_from_axes(center, u, -hw, v,  hh)

    tr = wall.transformation
    [p1.transform(tr), p2.transform(tr), p3.transform(tr), p4.transform(tr)]
  end

  def create_opening(wall, face, hit_local)
    m = Sketchup.active_model
    m.start_operation("Hapje Derë/Dritare", true)

    u, v, n = AJE::RoomBuilderProV3.axes_for_face(face)
    p_start, p_end, z_base = AJE::RoomBuilderProV3.base_segment_on_face(face)

    du0 = p_start.x*u.x + p_start.y*u.y + p_start.z*u.z
    du1 = p_end.x*u.x + p_end.y*u.y + p_end.z*u.z
    if du1 < du0
      p_start, p_end = p_end, p_start
    end

    w = AJE::RoomBuilderProV3.length_from_user(@s["w"])
    h = AJE::RoomBuilderProV3.length_from_user(@s["h"])
    sill = AJE::RoomBuilderProV3.length_from_user(@s["sill"])
    dist = AJE::RoomBuilderProV3.length_from_user(@s["dist"])

    placement = @s["placement"].to_s
    if placement == AJE::RoomBuilderProV3.t("center")
      mid = Geom::Point3d.new((p_start.x+p_end.x)*0.5, (p_start.y+p_end.y)*0.5, z_base)
      center = Geom::Point3d.new(mid.x, mid.y, z_base + sill + h*0.5)
    elsif placement == AJE::RoomBuilderProV3.t("dist_left")
      base = AJE::RoomBuilderProV3.point_plus_vec(p_start, u, dist)
      center = Geom::Point3d.new(base.x, base.y, z_base + sill + h*0.5)
    elsif placement == AJE::RoomBuilderProV3.t("dist_right")
      base = AJE::RoomBuilderProV3.point_plus_vec(p_end, u, -dist)
      center = Geom::Point3d.new(base.x, base.y, z_base + sill + h*0.5)
    else
      center = Geom::Point3d.new(hit_local.x, hit_local.y, z_base + sill + h*0.5)
    end

    hw = w.to_f*0.5
    hh = h.to_f*0.5
    p1 = AJE::RoomBuilderProV3.point_from_axes(center, u, -hw, v, -hh)
    p2 = AJE::RoomBuilderProV3.point_from_axes(center, u,  hw, v, -hh)
    p3 = AJE::RoomBuilderProV3.point_from_axes(center, u,  hw, v,  hh)
    p4 = AJE::RoomBuilderProV3.point_from_axes(center, u, -hw, v,  hh)

    cut_face = entities_for(wall).add_face(p1, p2, p3, p4)
    unless cut_face
      m.abort_operation
      UI.messagebox(AJE::RoomBuilderProV3.t("no_face"))
      return
    end

    thick = AJE::RoomBuilderProV3.thickness_along_normal_by_bounds(wall, n)
    thick = 200.mm if thick <= 0.1.mm
    cut_face.pushpull(-thick)

    m.commit_operation
  rescue => e
    m.abort_operation rescue nil
    UI.messagebox("Gabim hapje: #{e.message}\\n\\nShiko Ruby Console per detaje.")
    puts "ROOM BUILDER PRO - Opening Error: #{e.class}: #{e.message}"
    puts e.backtrace.join("\\n")
  end
end

# ------------------ Edit Room ------------------

# ------------------ Create Room: Segments (GLOBAL angles) ------------------
# Formati: "4000,0; 2000,90; 3000,-90"  (gjatësia, këndi në gradë GLOBAL)
# Këndi GLOBAL: 0 = +X, 90 = +Y, -90 = -Y, 45 = diagonale, etj.
def self.create_room_segments(segments_str, height_v, wall_thickness_v,
                              make_floor=true, make_ceiling=true,
                              floor_thickness_v=50, ceiling_thickness_v=50,
                              slab_offset_v=0, slab_footprint="Jashtë", dim_mode="Jashtë",
                              floor_mode="under")
  segs = segments_str.to_s.strip
  unless segs && segs.size > 0
    UI.messagebox((get_lang_key=="en") ? "Please enter segments." : "Ju lutem shkruani segmentet.")
    return
  end

  # Parse segments
  pts = []
  p = Geom::Point3d.new(0,0,0)
  pts << p
  items = segs.split(/[\n;]+/).map(&:strip).reject(&:empty?)
  items.each do |it|
    # allow "mur1=4000,90"
    it = it.split("=",2).last.strip if it.include?("=")
    a = it.split(",",2).map(&:strip)
    next if a.empty?
    len_s = a[0]
    ang_s = (a[1] || "0")
    len = length_from_user(len_s)
    ang = ang_s.to_f
    rad = ang * Math::PI / 180.0
    v = Geom::Vector3d.new(Math.cos(rad), Math.sin(rad), 0.0)
    v.length = len.to_f
    p = p.offset(v)
    pts << p
  end

  if pts.length < 4
    UI.messagebox((get_lang_key=="en") ? "Not enough segments to form a room." : "Nuk ka segmente të mjaftueshme për dhomë.")
    return
  end

  # Auto-close
  if pts.first.distance(pts.last) > 0.001
    pts << pts.first
  end

  # Determine polygon winding (signed area in XY)
  area = 0.0
  (0...(pts.length-1)).each do |i|
    x1 = pts[i].x; y1 = pts[i].y
    x2 = pts[i+1].x; y2 = pts[i+1].y
    area += (x1*y2 - x2*y1)
  end
  ccw = area > 0.0

  m = model
  ents = m.active_entities
  m.start_operation("Room Builder Pro - Segments", true)

  tag_walls   = ensure_tag(m, "AJE_Walls")
  tag_floor   = ensure_tag(m, "AJE_Floor")
  tag_ceiling = ensure_tag(m, "AJE_Ceiling")

  room = ents.add_group
  room.name  = "AJE_Room"
  room.layer = tag_walls
  room.set_attribute(ROOM_DICT, "mode", "segments")
  room.set_attribute(ROOM_DICT, "segments", segments_str.to_s)
  room.set_attribute(ROOM_DICT, "H", height_v)
  room.set_attribute(ROOM_DICT, "T", wall_thickness_v)
  room.set_attribute(ROOM_DICT, "make_floor", make_floor)
  room.set_attribute(ROOM_DICT, "make_ceiling", make_ceiling)
  room.set_attribute(ROOM_DICT, "floor_t", floor_thickness_v)
  room.set_attribute(ROOM_DICT, "ceiling_t", ceiling_thickness_v)
  room.set_attribute(ROOM_DICT, "slab_off", slab_offset_v)
  room.set_attribute(ROOM_DICT, "slab_from", slab_footprint.to_s)
  room.set_attribute(ROOM_DICT, "dim_mode", dim_mode.to_s)

  hlen = length_from_user(height_v)
  tlen = length_from_user(wall_thickness_v)

  # Create each wall as a group
  wall_index = 0
  zaxis = Geom::Vector3d.new(0,0,1)

  (0...(pts.length-1)).each do |i|
    p1 = pts[i]
    p2 = pts[i+1]
    edge = p2 - p1
    next if edge.length < 0.001
    dir = edge.clone
    dir.normalize!

    # outward normal in XY
    out = dir.cross(zaxis) # for CCW this points outward
    out.reverse! unless ccw

    # If dimensions are "Outside", push thickness inward
    if is_inside?(dim_mode)
      offset = out.clone
    else
      offset = out.clone
      offset.reverse!
    end
    offset.length = tlen.to_f

    g = room.entities.add_group
    g.layer = tag_walls
    wall_index += 1
    g.name = format("Wall_%02d", wall_index)

    q1 = Geom::Point3d.new(p1.x, p1.y, 0)
    q2 = Geom::Point3d.new(p2.x, p2.y, 0)
    q3 = q2.offset(offset)
    q4 = q1.offset(offset)

    f = g.entities.add_face(q1, q2, q3, q4)
    f.reverse! if f && f.normal.z < 0
    f.pushpull(hlen.to_f) if f
  end

  # Slabs (floor/ceiling): use input footprint; option "Brenda" not fully offset for arbitrary angles.
  slab_pts = pts[0..-2] # without duplicate last
  if make_floor
    fg = room.entities.add_group
    fg.layer = tag_floor
    fg.name = "AJE_Floor"
    f = fg.entities.add_face(slab_pts)
    if f
      f.reverse! if f.normal.z < 0
      ft = length_from_user(floor_thickness_v)
      off = length_from_user(slab_offset_v)
      z0 = (floor_mode.to_s == "under") ? -ft.to_f : 0.0
      tr = Geom::Transformation.translation([0,0,z0 + off.to_f])
      fg.transform!(tr)
      f.pushpull(-ft.to_f)
    end
  end
  if make_ceiling
    cg = room.entities.add_group
    cg.layer = tag_ceiling
    cg.name = "AJE_Ceiling"
    f = cg.entities.add_face(slab_pts)
    if f
      f.reverse! if f.normal.z < 0
      ct = length_from_user(ceiling_thickness_v)
      off = length_from_user(slab_offset_v)
      tr = Geom::Transformation.translation([0,0,hlen.to_f + off.to_f])
      cg.transform!(tr)
      f.pushpull(ct.to_f)
    end
  end

  m.commit_operation
end

def self.ui_edit_room
  sel = model.selection
  room = sel.grep(Sketchup::Group).find { |g| g.name.to_s == "AJE_Room" } ||
         (sel.first.is_a?(Sketchup::Group) && sel.first.name.to_s == "AJE_Room" ? sel.first : nil)
  unless room
    UI.messagebox(t("pick_room"))
    return
  end

  u = units_title
  out = t("outside")
  inn = t("inside")
  yn_yes = (get_lang_key == "en") ? "Yes" : "Po"
  yn_no  = (get_lang_key == "en") ? "No"  : "Jo"

  dim_mode    = room.get_attribute(ROOM_DICT, "dim_mode", out)
  l           = room.get_attribute(ROOM_DICT, "L", 5000)
  w           = room.get_attribute(ROOM_DICT, "W", 4000)
  h           = room.get_attribute(ROOM_DICT, "H", 2800)
  tt          = room.get_attribute(ROOM_DICT, "T", 200)
  make_floor  = room.get_attribute(ROOM_DICT, "make_floor", true)
  make_ceiling= room.get_attribute(ROOM_DICT, "make_ceiling", true)
  floor_t     = room.get_attribute(ROOM_DICT, "floor_t", 50)
  ceil_t      = room.get_attribute(ROOM_DICT, "ceiling_t", 50)
  slab_off    = room.get_attribute(ROOM_DICT, "slab_off", 0)
  slab_from   = room.get_attribute(ROOM_DICT, "slab_from", out)

  input = UI.inputbox(
    [t("dims_mode"),
     t("len_label") + " (#{u})",t("wid_label") + " (#{u})",t("hei_label") + " (#{u})",t("thk_label") + " (#{u})",
     t("floor_q"), t("ceiling_q"),
     "#{t('floor_thk')} (#{u})", "#{t('ceiling_thk')} (#{u})",
     "#{t('offset')} (#{u})",
     t("slab_from")],
    [dim_mode, l, w, h, tt,
     (make_floor ? yn_yes : yn_no),
     (make_ceiling ? yn_yes : yn_no),
     floor_t, ceil_t, slab_off, slab_from],
    ["#{out}|#{inn}","","","","","#{yn_yes}|#{yn_no}","#{yn_yes}|#{yn_no}","","","","#{out}|#{inn}"],
    "ROOM BUILDER PRO – " + t("edit_room")
  )
  return unless input

  dim_mode, l, w, h, tt, fl, ce, floor_t, ceil_t, slab_off, slab_from = input

  m = model
  m.start_operation("Edit Room", true)
  entities_for(room).clear!

  tag_walls   = ensure_tag(m, "AJE_Walls")
  tag_floor   = ensure_tag(m, "AJE_Floor")
  tag_ceiling = ensure_tag(m, "AJE_Ceiling")
  room.layer = tag_walls

  room.set_attribute(ROOM_DICT, "dim_mode", dim_mode.to_s)
  room.set_attribute(ROOM_DICT, "L", l)
  room.set_attribute(ROOM_DICT, "W", w)
  room.set_attribute(ROOM_DICT, "H", h)
  room.set_attribute(ROOM_DICT, "T", tt)
  room.set_attribute(ROOM_DICT, "make_floor", is_yes?(fl))
  room.set_attribute(ROOM_DICT, "make_ceiling", is_yes?(ce))
  room.set_attribute(ROOM_DICT, "floor_t", floor_t)
  room.set_attribute(ROOM_DICT, "ceiling_t", ceil_t)
  room.set_attribute(ROOM_DICT, "slab_off", slab_off)
  room.set_attribute(ROOM_DICT, "slab_from", slab_from.to_s)

  tlen = length_from_user(tt)
  hlen = length_from_user(h)
  l_in = length_from_user(l)
  w_in = length_from_user(w)

  l_outer = is_inside?(dim_mode) ? (l_in + 2.0 * tlen) : l_in
  w_outer = is_inside?(dim_mode) ? (w_in + 2.0 * tlen) : w_in

  outer = [
    Geom::Point3d.new(0,0,0),
    Geom::Point3d.new(l_outer,0,0),
    Geom::Point3d.new(l_outer,w_outer,0),
    Geom::Point3d.new(0,w_outer,0)
  ]
  inner = [
    Geom::Point3d.new(tlen,tlen,0),
    Geom::Point3d.new(l_outer - tlen,tlen,0),
    Geom::Point3d.new(l_outer - tlen,w_outer - tlen,0),
    Geom::Point3d.new(tlen,w_outer - tlen,0)
  ]

  4.times do |i2|
    p1 = outer[i2]
    p2 = outer[(i2+1) % 4]
    p3 = inner[(i2+1) % 4]
    p4 = inner[i2]
    wall = entities_for(room).add_group
    wall.name = "Wall_#{format('%02d', i2+1)}"
    wall.layer = tag_walls
    wall.set_attribute(ROOM_DICT, "type", "wall")
    f = entities_for(wall).add_face(p1,p2,p3,p4)
    if f
      f.reverse! if f.normal.z < 0
      f.pushpull(hlen)
    end
  end

  slab_poly = is_inside?(slab_from) ? inner : outer
  floor_len = length_from_user(floor_t)
  ceil_len  = length_from_user(ceil_t)
  off_len   = length_from_user(slab_off)

  if is_yes?(fl)
    g = entities_for(room).add_group
    g.name = "Floor"
    g.layer = tag_floor
    pts = slab_poly.map { |p| Geom::Point3d.new(p.x, p.y, off_len) }
    f = g.entities.add_face(pts)
    if f
      f.reverse! if f.normal.z > 0
      f.pushpull(-floor_len)
    end
  end

  if is_yes?(ce)
    g2 = entities_for(room).add_group
    g2.name = "Ceiling"
    g2.layer = tag_ceiling
    pts2 = slab_poly.map { |p| Geom::Point3d.new(p.x, p.y, hlen + off_len) }
    f2 = g2.entities.add_face(pts2)
    if f2
      f2.reverse! if f2.normal.z < 0
      f2.pushpull(ceil_len)
    end
  end

  m.commit_operation
end
# ------------------ Menu & Toolbar ------------------
def self.add_menus
  return if defined?(@@menus_added) && @@menus_added
  @@menus_added = true
  ext = UI.menu("Extensions")
  ext.add_item("ROOM BUILDER PRO – " + t("create_room")) { ui_create_room }
  ext.add_item("ROOM BUILDER PRO – " + t("openings")) { activate_opening_tool }
  ext.add_item("ROOM BUILDER PRO – " + t("edit_room")) { ui_edit_room }
  ext.add_separator
  ext.add_item("ROOM BUILDER PRO – " + t("settings")) { ui_settings }
end


def self.apply_language!
  # Update all command texts/menus/tooltips when language changes (live)
  if defined?(@@cmd_room) && @@cmd_room
    @@cmd_room.menu_text = t("create_room") rescue nil
    @@cmd_room.tooltip   = "ROOM BUILDER PRO – " + t("create_room") rescue @@cmd_room.tooltip
  end
  if defined?(@@cmd_open) && @@cmd_open
    @@cmd_open.menu_text = t("openings") rescue nil
    @@cmd_open.tooltip   = "ROOM BUILDER PRO – " + t("openings") rescue @@cmd_open.tooltip
  end
  if defined?(@@cmd_edit) && @@cmd_edit
    @@cmd_edit.menu_text = t("edit_room") rescue nil
    @@cmd_edit.tooltip   = "ROOM BUILDER PRO – " + t("edit_room") rescue @@cmd_edit.tooltip
  end
  if defined?(@@cmd_set) && @@cmd_set
    @@cmd_set.menu_text = t("settings") rescue nil
    @@cmd_set.tooltip   = "ROOM BUILDER PRO – " + t("settings") rescue @@cmd_set.tooltip
  end

  # Update toolbar title doesn't change reliably; keep stable.
  create_toolbar(true) rescue nil
end

def self.create_toolbar(force=false)
  # IMPORTANT: Toolbar must not duplicate when language changes.
  # We create it once and then only update labels/tooltips/icons.
  if defined?(@@toolbar) && @@toolbar
    # Update tooltips (language-dependent)
    @@cmd_room.menu_text = t("create_room")
    @@cmd_room.tooltip = "ROOM BUILDER PRO – " + t("create_room") if defined?(@@cmd_room) && @@cmd_room
    @@cmd_open.menu_text = t("openings")
    @@cmd_open.tooltip = "ROOM BUILDER PRO – " + t("openings")    if defined?(@@cmd_open) && @@cmd_open
    @@cmd_edit.menu_text = t("edit_room")
    @@cmd_edit.tooltip = "ROOM BUILDER PRO – " + t("edit_room")   if defined?(@@cmd_edit) && @@cmd_edit
    @@cmd_set.menu_text = t("settings")
    @@cmd_set.tooltip  = "ROOM BUILDER PRO – " + t("settings")    if defined?(@@cmd_set)  && @@cmd_set
    @@toolbar.show
    return
  end

  @@toolbar = ::AJStudioPro.module_toolbar("ROOM BUILDER PRO")
  icons_dir = File.join(__dir__, "assets", "icons")

  @@cmd_room = UI::Command.new(t("create_room")) { ui_create_room }
  @@cmd_room.menu_text = t("create_room")
  @@cmd_room.menu_text = t("create_room")
    @@cmd_room.tooltip = "ROOM BUILDER PRO – " + t("create_room")
  @@cmd_room.small_icon = File.join(icons_dir, "room_pro.svg")
  @@cmd_room.large_icon = File.join(icons_dir, "room_pro.svg")

  @@cmd_open = UI::Command.new(t("openings")) { activate_opening_tool }
  @@cmd_open.menu_text = t("openings")
  @@cmd_open.menu_text = t("openings")
    @@cmd_open.tooltip = "ROOM BUILDER PRO – " + t("openings")
  @@cmd_open.small_icon = File.join(icons_dir, "opening_pro.svg")
  @@cmd_open.large_icon = File.join(icons_dir, "opening_pro.svg")

  @@cmd_edit = UI::Command.new(t("edit_room")) { ui_edit_room }
  @@cmd_edit.menu_text = t("edit_room")
  @@cmd_edit.menu_text = t("edit_room")
    @@cmd_edit.tooltip = "ROOM BUILDER PRO – " + t("edit_room")
  @@cmd_edit.small_icon = File.join(icons_dir, "room_edit_pro.svg")
  @@cmd_edit.large_icon = File.join(icons_dir, "room_edit_pro.svg")

  @@cmd_set = UI::Command.new(t("settings")) { ui_settings }
  @@cmd_set.menu_text = t("settings")
  @@cmd_set.tooltip = "ROOM BUILDER PRO – " + t("settings")
  @@cmd_set.small_icon = File.join(icons_dir, "settings_pro.svg")
  @@cmd_set.large_icon = File.join(icons_dir, "settings_pro.svg")

  @@toolbar.add_item(@@cmd_room)
  @@toolbar.add_item(@@cmd_open)
  @@toolbar.add_item(@@cmd_edit)
  @@toolbar.add_item(@@cmd_set)
  @@toolbar.show
end

def self.init!
  add_menus
  create_toolbar
end

unless file_loaded?(__FILE__)
  UI.start_timer(0, false) { AJE::RoomBuilderProV3.init! }
  file_loaded(__FILE__)
end

end
end

    # Kthen entities për Group ose ComponentInstance (për të shmangur gabimin: undefined method `entities`)
    def entities_for(obj)
      return nil unless obj
      if obj.respond_to?(:entities)
        obj.entities
      elsif obj.is_a?(Sketchup::ComponentInstance)
        obj.definition.entities
      else
        nil
      end
    end

