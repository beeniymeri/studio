# frozen_string_literal: true
require 'sketchup.rb'
require 'json'
require 'securerandom'

module AJ
  module FloorStudioPro
    ROOT = File.expand_path(__dir__) unless const_defined?(:ROOT)
    VERSION = '1.0.4' unless const_defined?(:VERSION)
  end
end

require File.join(AJ::FloorStudioPro::ROOT, 'core', 'utils')
require File.join(AJ::FloorStudioPro::ROOT, 'core', 'library')
require File.join(AJ::FloorStudioPro::ROOT, 'geometry', 'face_data')
require File.join(AJ::FloorStudioPro::ROOT, 'geometry', 'clipper')
require File.join(AJ::FloorStudioPro::ROOT, 'patterns', 'pattern_engine')
require File.join(AJ::FloorStudioPro::ROOT, 'materials', 'material_manager')
require File.join(AJ::FloorStudioPro::ROOT, 'geometry', 'floor_builder')
require File.join(AJ::FloorStudioPro::ROOT, 'geometry', 'skirting_builder')
require File.join(AJ::FloorStudioPro::ROOT, 'reports', 'reporter')
require File.join(AJ::FloorStudioPro::ROOT, 'core', 'controller')

AJ::FloorStudioPro::Controller.register
