# frozen_string_literal: true

module AJ
  module FloorStudioPro
    module Reporter
      extend self

      def save_for(group)
        data = FloorBuilder.data_from_group(group)
        unless data
          UI.messagebox('Zgjidh një dysheme të krijuar me AJ FLOOR STUDIO PRO.')
          return nil
        end
        model = Sketchup.active_model
        model_name = File.basename(model.path.to_s, File.extname(model.path.to_s))
        model_name = 'SketchUp_Project' if model_name.empty?
        default = "AJ_Floor_Report_#{Utils.slug(data['params']['room_name'])}.html"
        path = UI.savepanel('Ruaj AJ FLOOR REPORT', model.path.to_s.empty? ? nil : File.dirname(model.path), default)
        return nil unless path
        path += '.html' unless File.extname(path).downcase == '.html'
        File.write(path, html_report(data, model_name), mode: 'w', encoding: 'UTF-8')
        UI.openURL("file:///#{path.tr('\\', '/')}") if UI.respond_to?(:openURL)
        path
      rescue StandardError => e
        UI.messagebox("Raporti dështoi: #{e.message}")
        nil
      end

      def html_report(data, model_name)
        p = data['params']
        s = data['stats']
        cuts = s['cut_list'] || {}
        cut_rows = if cuts.empty?
                     '<tr><td colspan="2">Nuk ka prerje të regjistruara / proxy mode.</td></tr>'
                   else
                     cuts.map { |dim, qty| "<tr><td>#{Utils.html_escape(dim)} mm</td><td>#{qty}</td></tr>" }.join
                   end
        svg = layout_svg(data['face_data'], p)
        <<~HTML
          <!doctype html>
          <html lang="sq">
          <head>
            <meta charset="utf-8">
            <title>AJ FLOOR REPORT</title>
            <style>
              body{font-family:Arial,Helvetica,sans-serif;margin:28px;color:#20242b;background:#fff}
              h1{margin:0;font-size:24px} .muted{color:#6d737c}.head{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #d7a93d;padding-bottom:16px;margin-bottom:22px}
              .grid{display:grid;grid-template-columns:1fr 1fr;gap:18px}.card{border:1px solid #dcdfe4;border-radius:10px;padding:16px}.card h2{font-size:15px;margin:0 0 12px;text-transform:uppercase;letter-spacing:.08em}
              table{width:100%;border-collapse:collapse}td,th{padding:8px 9px;border-bottom:1px solid #eceef1;text-align:left;font-size:13px}th{background:#f6f7f9}.num{text-align:right}
              .total{font-size:18px;font-weight:bold}.plan{margin-top:18px}.warn{background:#fff6d8;border:1px solid #e6c45f;padding:10px;border-radius:8px;margin:12px 0}.foot{margin-top:24px;font-size:11px;color:#777}
              svg{width:100%;height:320px;background:#fafafa;border:1px solid #e1e3e6;border-radius:8px}
              @media print{body{margin:12mm}.grid{gap:10mm}.card{break-inside:avoid}}
            </style>
          </head>
          <body>
            <div class="head"><div><h1>AJ FLOOR REPORT</h1><div class="muted">#{Utils.html_escape(model_name)} · AJ FLOOR STUDIO PRO v#{VERSION}</div></div><div><b>Dhoma:</b> #{Utils.html_escape(p['room_name'])}</div></div>
            #{s['proxy'] ? '<div class="warn">Kjo dysheme është gjeneruar në PROXY MODE për performancë. Raporti i sipërfaqes është aktiv, por cut-list i detajuar kërkon REAL GEOMETRY.</div>' : ''}
            <div class="grid">
              <div class="card"><h2>Konfigurimi</h2><table>
                <tr><td>Modeli</td><td>#{Utils.html_escape(s['floor_model'] || p['name'])}</td></tr>
                <tr><td>Pattern</td><td>#{Utils.html_escape(p['pattern'])}</td></tr>
                <tr><td>Dimensioni</td><td>#{Utils.html_escape(s['dimension_mm'])} mm</td></tr>
                <tr><td>Fuga / Gap</td><td>#{p['gap_mm']} mm</td></tr>
                <tr><td>Këndi</td><td>#{p['rotation_deg']}°</td></tr>
                <tr><td>Trashësia</td><td>#{p['thickness_mm']} mm</td></tr>
                <tr><td>Mode</td><td>#{Utils.html_escape(p['mode'])}</td></tr>
                <tr><td>Underlay</td><td>#{Utils.html_escape(p['underlay'])}</td></tr>
              </table></div>
              <div class="card"><h2>Kalkulimi</h2><table>
                <tr><td>Net Area</td><td class="num">#{s['net_area_m2']} m²</td></tr>
                <tr><td>Full pieces</td><td class="num">#{s['full_pieces']}</td></tr>
                <tr><td>Cut pieces</td><td class="num">#{s['cut_pieces']}</td></tr>
                <tr><td>Auto waste</td><td class="num">#{s['auto_waste_pct'] || '-'}%</td></tr>
                <tr><td>Waste përdorur</td><td class="num">#{s['waste_pct']}%</td></tr>
                <tr><td>Required</td><td class="num">#{s['required_m2']} m²</td></tr>
                <tr><td>Boxes</td><td class="num">#{s['boxes']}</td></tr>
                <tr><td>Purchased</td><td class="num">#{s['purchased_m2']} m²</td></tr>
              </table></div>
            </div>
            <div class="grid" style="margin-top:18px">
              <div class="card"><h2>Cut List</h2><table><tr><th>Dimensioni i prerjes</th><th>Sasia</th></tr>#{cut_rows}</table></div>
              <div class="card"><h2>Kosto</h2><table>
                <tr><td>Material</td><td class="num">€ #{format('%.2f', s['material_cost'].to_f)}</td></tr>
                <tr><td>Montim</td><td class="num">€ #{format('%.2f', s['labor_cost'].to_f)}</td></tr>
                <tr><td class="total">TOTAL</td><td class="num total">€ #{format('%.2f', s['total_cost'].to_f)}</td></tr>
              </table></div>
            </div>
            <div class="card plan"><h2>Floor Layout Plan</h2>#{svg}</div>
            <div class="foot">Raporti gjenerohet nga parametrat dhe gjeometria e objektit AJ_FLOOR të ruajtur në SKP. Kontrollo gjithmonë dimensionet në kantier para prerjes finale.</div>
          </body></html>
        HTML
      end

      def layout_svg(face_data, params)
        loops = face_data.loops
        pts = loops.flat_map { |l| l['points'] }
        return '<div>Layout unavailable.</div>' if pts.empty?
        xs = pts.map { |p| p[0] }
        ys = pts.map { |p| p[1] }
        minx, maxx = xs.min, xs.max
        miny, maxy = ys.min, ys.max
        w = [maxx - minx, 1.0].max
        h = [maxy - miny, 1.0].max
        scale = [720.0 / w, 280.0 / h].min
        ox = 40 - minx * scale
        oy = 300 + miny * scale
        paths = loops.map do |loop|
          d = loop['points'].map.with_index do |p, i|
            x = p[0] * scale + ox
            y = oy - p[1] * scale
            "#{i.zero? ? 'M' : 'L'} #{x.round(2)} #{y.round(2)}"
          end.join(' ') + ' Z'
          "<path d=\"#{d}\" fill=\"#{loop['outer'] ? '#f4efe3' : '#ffffff'}\" stroke=\"#222\" stroke-width=\"1.4\"/>"
        end.join
        angle = params['rotation_deg'].to_f * Math::PI / 180.0
        cx = 400; cy = 160; len = 80
        ax = cx + Math.cos(angle) * len
        ay = cy - Math.sin(angle) * len
        <<~SVG
          <svg viewBox="0 0 800 320" xmlns="http://www.w3.org/2000/svg">
            #{paths}
            <defs><marker id="arr" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto"><path d="M0,0 L0,6 L9,3 z" fill="#c58d19"/></marker></defs>
            <line x1="#{cx}" y1="#{cy}" x2="#{ax.round(1)}" y2="#{ay.round(1)}" stroke="#c58d19" stroke-width="4" marker-end="url(#arr)"/>
            <text x="#{cx + 8}" y="#{cy - 8}" font-size="12" fill="#6b5520">DIRECTION #{params['rotation_deg']}°</text>
          </svg>
        SVG
      end
    end
  end
end
