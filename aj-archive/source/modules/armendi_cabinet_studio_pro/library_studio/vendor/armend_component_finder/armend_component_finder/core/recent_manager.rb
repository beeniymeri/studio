# frozen_string_literal: true
require 'json'
require 'fileutils'

module ArmendComponentFinder
  class RecentManager
    LIMIT = 80
    attr_reader :items

    def initialize(file_path)
      @file_path = file_path
      @items = []
      load_items
    end

    def touch(path)
      key = normalise(path)
      @items.delete_if { |p| normalise(p) == key }
      @items.unshift(path.to_s)
      @items = @items.first(LIMIT)
      save_items
      @items
    end

    private

    def normalise(path)
      path.to_s.tr('\\', '/').gsub(%r{/+}, '/')
    end

    def load_items
      return unless File.exist?(@file_path)
      raw = JSON.parse(File.read(@file_path)) rescue []
      @items = Array(raw).map(&:to_s).select { |p| !p.empty? }.first(LIMIT)
    rescue
      @items = []
    end

    def save_items
      dir = File.dirname(@file_path)
      FileUtils.mkdir_p(dir) unless Dir.exist?(dir)
      File.write(@file_path, JSON.pretty_generate(@items))
    rescue
      nil
    end
  end
end
