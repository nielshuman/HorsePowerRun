# frozen_string_literal: true

# With SHOW_HIDDEN_PAGES=true, as on https://hpr-preview.netlify.app, pages with "published: false" and
# "preview: true" ("Tonen op de testsite" in Tina) are shown like all others, also in the menu.
# The layouts put a notice on them (page.hidden), and head.html keeps the whole site out of search engines
# (site.preview).
if ENV["SHOW_HIDDEN_PAGES"] == "true"
  Jekyll::Hooks.register :site, :post_read do |site|
    site.config["preview"] = true
    site.pages.each do |page|
      next unless page.data["published"] == false && page.data["preview"] == true

      page.data.delete("published")
      page.data["hidden"] = true
    end
  end
end
