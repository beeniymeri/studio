# frozen_string_literal: true
require 'sketchup.rb'

begin
  require File.join(__dir__, 'room_builder_pro_v3_main.rb')
rescue Exception => e
  msg = "ROOM BUILDER PRO – Gabim ngarkimi:\n#{e.class}: #{e.message}\n\nHape Window → Ruby Console për detaje."
  UI.messagebox(msg) rescue nil
  puts msg
  puts e.backtrace.join("\n")
end
