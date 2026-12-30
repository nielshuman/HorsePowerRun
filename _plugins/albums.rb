# frozen_string_literal: true

require "json"
require "net/http"

# Asks the API for the photo albums once per build, so the photo page also has them without JavaScript.
# assets/js/photos.js asks again in the browser, and makes the albums the same way as _includes/gallery.html.
# In the pages: site.data.albums, with id, title, parent, count and cover (see api/src/albums.ts).
# If the API does not answer it is empty, until the browser fills it in.
class Albums < Jekyll::Generator
  def generate(site)
    @albums ||= ask(URI("#{site.config["api"]}/albums")).fetch("albums")
    site.data["albums"] = @albums
  rescue StandardError => e
    Jekyll.logger.warn "Albums:", "no photo albums from the API (#{e.class}: #{e.message})"
    site.data["albums"] = []
  end

  private

  def ask(uri)
    response = Net::HTTP.start(uri.host, uri.port, use_ssl: uri.scheme == "https", open_timeout: 5, read_timeout: 15) do |http|
      http.get(uri.request_uri)
    end
    raise "the API answered #{response.code}" unless response.is_a?(Net::HTTPOK)

    JSON.parse(response.body)
  end
end
