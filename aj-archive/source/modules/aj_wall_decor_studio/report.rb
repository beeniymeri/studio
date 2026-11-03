# frozen_string_literal: true
require 'csv'
require 'json'

module AJ
  module WallDecorStudio
    module Report
      module_function

      def save_cutlist(entity)
        cfg, met = Core.read_metadata(entity)
        path = UI.savepanel('Save AJ Wall Decor Cut List', '', 'AJ_Wall_Decor_CutList.csv')
        return unless path
        CSV.open(path, 'w') do |csv|
          csv << %w[Part Length_mm Width_mm Depth_mm Quantity Material]
          if met['type'] == 'slat' || met['type'] == 'fluted'
            lengths = met['lengths_mm'] || []
            grouped = lengths.group_by { |l| l.round(1) }
            grouped.each do |len, vals|
              csv << [cfg['model_id'], len, cfg['slat_width'], cfg['slat_depth'], vals.length, cfg['material']]
            end
          else
            csv << [cfg['model_id'], cfg['panel_height'], cfg['panel_width'], cfg['panel_depth'], met['quantity'], cfg['material']]
          end
        end
        UI.messagebox("Cut list saved:\n#{path}")
      end

      def save_html(entity)
        cfg, met = Core.read_metadata(entity)
        path = UI.savepanel('Save AJ Wall Decor Report', '', 'AJ_Wall_Decor_Report.html')
        return unless path
        unit_price = (cfg['unit_price'] || 0).to_f
        waste = (cfg['waste_pct'] || 10).to_f / 100.0
        net = (met['net_m2'] || 0).to_f
        calc_qty = net * (1.0 + waste)
        total = calc_qty * unit_price
        html = <<~HTML
          <!doctype html><html><head><meta charset="utf-8"><title>AJ Wall Decor Report</title>
          <style>body{font-family:Arial;margin:32px;color:#222}h1{margin-bottom:4px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}.card{border:1px solid #ddd;border-radius:10px;padding:14px}table{border-collapse:collapse;width:100%;margin-top:20px}td,th{border:1px solid #ddd;padding:8px;text-align:left}</style></head>
          <body><h1>AJ WALL DECOR REPORT</h1><p>AJ Wall Decor Studio PRO</p>
          <div class="grid"><div class="card"><b>Model</b><br>#{cfg['model_id']}</div><div class="card"><b>Material</b><br>#{cfg['material']}</div><div class="card"><b>Orientation</b><br>#{cfg['angle']}°</div><div class="card"><b>Pattern</b><br>#{cfg['pattern']}</div></div>
          <table><tr><th>Metric</th><th>Value</th></tr>
          <tr><td>Net area</td><td>#{net.round(3)} m²</td></tr><tr><td>Waste</td><td>#{(waste*100).round(1)}%</td></tr><tr><td>Quantity / pieces</td><td>#{met['quantity']}</td></tr><tr><td>Linear meters</td><td>#{met['linear_m']}</td></tr><tr><td>Unit price</td><td>€ #{unit_price.round(2)}</td></tr><tr><td>Estimated total</td><td>€ #{total.round(2)}</td></tr></table>
          </body></html>
        HTML
        File.write(path, html)
        UI.messagebox("Report saved:\n#{path}")
      end
    end
  end
end
