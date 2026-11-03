# encoding: UTF-8
require 'sketchup.rb'
require 'extensions.rb'
module AJClickChange2SQ
  unless file_loaded?(__FILE__)
    ext = SketchupExtension.new('AJ Click Change 2 – Shqip', 'aj_click_change_2/main')
    ext.description = 'Ndërrim i komponentëve të kuzhinës në shqip. Version i pavarur i bazuar në sjelljen publike të Click-Change 2.'
    ext.version = '1.1.0'
    ext.creator = 'Armend Jetishi Edition'
    Sketchup.register_extension(ext, true)
    file_loaded(__FILE__)
  end
end
