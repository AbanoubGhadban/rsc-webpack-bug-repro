# frozen_string_literal: true

class FoucTestController < ApplicationController
  layout "react_on_rails_default"

  include ReactOnRailsPro::Stream

  def index
    stream_view_containing_react_components(template: "fouc_test/index")
  end
end
