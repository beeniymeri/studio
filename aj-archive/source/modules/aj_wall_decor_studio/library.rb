# frozen_string_literal: true
require 'json'

module AJ
  module WallDecorStudio
    module Library
      module_function

      FILE = File.join(File.dirname(__FILE__), 'assets', 'wall_decor_library.json')

      def all
        @all ||= JSON.parse(File.read(FILE, encoding: 'UTF-8'))
      rescue StandardError => e
        UI.messagebox("AJ Wall Decor: library error: #{e.message}")
        []
      end

      def find(id)
        all.find { |m| m['id'] == id.to_s }
      end

      def categories
        all.map { |m| m['category'] }.uniq
      end
    end
  end
end
