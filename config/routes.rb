Rails.application.routes.draw do
  get 'hello_server', to: 'hello_server#index'
  get 'styled_demo', to: 'styled_demo#index'

  # FOUC Test routes - catch-all for client-side routing
  get 'fouc_test', to: 'fouc_test#index'
  get 'fouc_test/*all', to: 'fouc_test#index'

  rsc_payload_route
  # Define your application routes per the DSL in https://guides.rubyonrails.org/routing.html

  # Reveal health status on /up that returns 200 if the app boots with no exceptions, otherwise 500.
  # Can be used by load balancers and uptime monitors to verify that the app is live.
  get "up" => "rails/health#show", as: :rails_health_check

  # Render dynamic PWA files from app/views/pwa/* (remember to link manifest in application.html.erb)
  # get "manifest" => "rails/pwa#manifest", as: :pwa_manifest
  # get "service-worker" => "rails/pwa#service_worker", as: :pwa_service_worker

  # Defines the root path route ("/")
  root "fouc_test#index"
end
