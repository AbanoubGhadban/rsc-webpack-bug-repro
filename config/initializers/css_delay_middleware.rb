# frozen_string_literal: true

# Middleware that delays CSS file responses by 10 seconds
# This is used to test for Flash of Unstyled Content (FOUC)
class CssDelayMiddleware
  CSS_DELAY_SECONDS = 10

  def initialize(app)
    @app = app
  end

  def call(env)
    request_path = env['PATH_INFO']

    # Log all static asset requests for debugging
    if request_path.include?('/packs/')
      puts "[CssDelayMiddleware] Asset request: #{request_path}"
    end

    # Only delay CSS files
    if request_path.end_with?('.css')
      puts "[CssDelayMiddleware] *** DELAYING CSS for #{CSS_DELAY_SECONDS}s: #{request_path}"
      sleep(CSS_DELAY_SECONDS)
      puts "[CssDelayMiddleware] *** CSS delay complete: #{request_path}"
    end

    @app.call(env)
  end
end

# Insert the middleware at the beginning of the stack
Rails.application.config.middleware.insert_before 0, CssDelayMiddleware
