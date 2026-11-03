# frozen_string_literal: true
require 'sketchup.rb'

module ArmendiEditionDizajni3D
  module VendorLoader
    DummyToolbar = Struct.new(:name) do
      def add_item(*); end
      def add_separator; end
      def show; end
      def restore; end
      def hide; end
    end

    class DummyMenu
      def add_item(*); end
      def add_submenu(*); self; end
      def add_separator; end
    end

    def self.suppress_ui
      toolbar_klass = UI::Toolbar
      orig_toolbar_new = toolbar_klass.method(:new)
      orig_menu = UI.method(:menu)
      orig_timer = UI.method(:start_timer)

      toolbar_klass.define_singleton_method(:new) { |name| DummyToolbar.new(name) }
      UI.define_singleton_method(:menu) { |_name| DummyMenu.new }
      UI.define_singleton_method(:start_timer) { |_a,_b=nil,&_blk| 0 }

      yield
    ensure
      toolbar_klass.define_singleton_method(:new, orig_toolbar_new)
      UI.define_singleton_method(:menu, orig_menu)
      UI.define_singleton_method(:start_timer, orig_timer)
    end

    def self.load_component_finder
      return if defined?(::ArmendComponentFinder)
      suppress_ui do
        require_relative 'vendor/armend_component_finder/armend_component_finder/loader'
      end
    end

    def self.load_redakto
      return if defined?(::ArmendJetishi) && defined?(::ArmendJetishi::RedaktoKomponenten)
      suppress_ui do
        require_relative 'vendor/redakto_komponenten/redakto_komponenten/loader'
      end
    end

    def self.load_room_builder
      return if defined?(::AJE) && defined?(::AJE::RoomBuilderProV3)
      suppress_ui do
        require_relative 'vendor/room_builder_pro_v3/room_builder_pro_v3/bootstrap'
      end
      if defined?(::AJE) && defined?(::AJE::RoomBuilderProV3) && ::AJE::RoomBuilderProV3.respond_to?(:init!)
        suppress_ui { ::AJE::RoomBuilderProV3.init! }
      end
    end

    def self.load_offer_pro
      return if defined?(::ArmendiEditionDizajni3D::OfferPro) && ::ArmendiEditionDizajni3D::OfferPro.respond_to?(:open_dialog)
      suppress_ui do
        require_relative 'vendor/armendi_offer_pro/main'
      end
    end
  end
end
