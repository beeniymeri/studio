# frozen_string_literal: true

module AJ
  module FloorStudioPro
    module Utils
      extend self

      EPS = 1.0e-7

      def mm(value)
        value.to_f.mm
      end

      def mm_value(length)
        length.to_f * 25.4
      end

      def clamp(value, min_v, max_v)
        [[value.to_f, min_v.to_f].max, max_v.to_f].min
      end

      def safe_float(value, fallback = 0.0)
        Float(value)
      rescue StandardError
        fallback.to_f
      end

      def safe_int(value, fallback = 0)
        Integer(value)
      rescue StandardError
        fallback.to_i
      end

      def json(obj)
        JSON.generate(obj)
      end

      def parse_json(str, fallback = {})
        return fallback if str.nil? || str.to_s.empty?
        JSON.parse(str)
      rescue StandardError
        fallback
      end

      def p2(point)
        [point.x.to_f, point.y.to_f]
      end

      def polygon_area(poly)
        return 0.0 if poly.nil? || poly.length < 3
        s = 0.0
        poly.each_with_index do |p, i|
          q = poly[(i + 1) % poly.length]
          s += p[0] * q[1] - q[0] * p[1]
        end
        s.abs * 0.5
      end

      def signed_polygon_area(poly)
        return 0.0 if poly.nil? || poly.length < 3
        s = 0.0
        poly.each_with_index do |p, i|
          q = poly[(i + 1) % poly.length]
          s += p[0] * q[1] - q[0] * p[1]
        end
        s * 0.5
      end

      def bbox2(poly)
        xs = poly.map { |p| p[0] }
        ys = poly.map { |p| p[1] }
        [xs.min, ys.min, xs.max, ys.max]
      end

      def bbox_overlap?(a, b, eps = EPS)
        !(a[2] < b[0] - eps || b[2] < a[0] - eps || a[3] < b[1] - eps || b[3] < a[1] - eps)
      end

      def rotate_xy(x, y, angle_rad)
        c = Math.cos(angle_rad)
        s = Math.sin(angle_rad)
        [x * c - y * s, x * s + y * c]
      end

      def slug(text)
        text.to_s.downcase.gsub(/[^a-z0-9]+/, '_').gsub(/^_+|_+$/, '')
      end

      def html_escape(text)
        text.to_s.gsub('&', '&amp;').gsub('<', '&lt;').gsub('>', '&gt;').gsub('"', '&quot;').gsub("'", '&#39;')
      end

      def operation(model, name)
        model.start_operation(name, true)
        begin
          result = yield
          model.commit_operation
          result
        rescue StandardError => e
          model.abort_operation
          raise e
        end
      end

      def notify(message)
        UI.messagebox(message.to_s)
      end
    end
  end
end
