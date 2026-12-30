# frozen_string_literal: true

require "json"
require "net/http"

# Asks Lychee for the public albums once per build, for the overview of the photo page (_includes/photos.html).
# The browser cannot do that itself: Lychee only lets other websites read the photos of one album.
# So a new album shows up after the next build; new photos in an album show up by themselves.
# In the pages: site.data.albums, with id, title, parent (an id, or nil), count and cover.
# If Lychee does not answer it is empty, and the page links to Lychee instead.
class Albums < Jekyll::Generator
  def generate(site)
    @lychee = site.config["photos"]
    # Newest year first
    @albums ||= top_level.reverse.flat_map { |album| with_children(album) }
    site.data["albums"] = @albums
  rescue StandardError => e
    Jekyll.logger.warn "Albums:", "no albums from Lychee (#{e.class}: #{e.message})"
    site.data["albums"] = []
  end

  private

  def top_level
    list("root", nil)
  end

  # The albums inside another one, by title
  def list(id, parent)
    found = ask("/api/v3/Albums/#{id}")
    albums = found["ids"].each_index.map do |i|
      next if found["is_password_requireds"][i] || found["is_link_requireds"][i]

      { "id" => found["ids"][i], "title" => found["titles"][i], "parent" => parent,
        "count" => found["num_photos"][i], "cover_id" => found["cover_ids"][i] }
    end
    albums.compact.sort_by { |album| album["title"].downcase }
  end

  # The album itself, followed by all albums in it. Without any photos it is left out.
  def with_children(album)
    children = list(album["id"], album["id"]).map { |child| with_children(child) }.reject(&:empty?)
    album["cover"] = cover(album) || children.dig(0, 0, "cover")
    album["count"] += children.sum { |child| child.first["count"] }
    return [] if album["count"].zero?

    [album, *children.flatten]
  end

  def cover(album)
    photos = ask("/api/v2/Embed/#{album["id"]}")["photos"]
    photo = photos.find { |candidate| candidate["id"] == album["cover_id"] } || photos.first
    sizes = photo&.fetch("size_variants") || {}
    (sizes["small2x"] || sizes["small"] || sizes["thumb2x"])&.fetch("url")
  end

  def ask(path)
    uri = URI(@lychee + path)
    # Lychee refuses a request for its album list without this content type
    headers = { "Accept" => "application/json", "Content-Type" => "application/json" }
    response = Net::HTTP.start(uri.host, uri.port, use_ssl: uri.scheme == "https", open_timeout: 5, read_timeout: 10) do |http|
      http.get(uri.request_uri, headers)
    end
    raise "#{path} answered #{response.code}" unless response.is_a?(Net::HTTPOK)

    JSON.parse(response.body)
  end
end
