# frozen_string_literal: true

require "json"
require "net/http"

# Asks the API for the date and prices once per build, so the pages also have them without JavaScript.
# assets/js/edition.js checks them again in the browser, and writes them the same way as here.
# In the pages: site.data.edition.nl.event_date, .refund_before, .participant and .passenger.
# If the API does not answer, these are empty and the includes show "…" until the browser fills it in.
class Edition < Jekyll::Generator
  priority :highest

  DAYS = {
    "nl" => %w[zondag maandag dinsdag woensdag donderdag vrijdag zaterdag],
    "en" => %w[Sunday Monday Tuesday Wednesday Thursday Friday Saturday],
    "de" => %w[Sonntag Montag Dienstag Mittwoch Donnerstag Freitag Samstag],
    "fr" => %w[dimanche lundi mardi mercredi jeudi vendredi samedi],
  }.freeze
  MONTHS = {
    "nl" => %w[januari februari maart april mei juni juli augustus september oktober november december],
    "en" => %w[January February March April May June July August September October November December],
    "de" => %w[Januar Februar März April Mai Juni Juli August September Oktober November Dezember],
    "fr" => %w[janvier février mars avril mai juin juillet août septembre octobre novembre décembre],
  }.freeze

  def generate(site)
    @edition ||= fetch("#{site.config["api"]}/edition")
    site.data["edition"] = DAYS.keys.to_h { |lang| [lang, texts(lang)] }
  rescue StandardError => e
    Jekyll.logger.warn "Edition:", "no dates and prices from the API (#{e.class}: #{e.message})"
    site.data["edition"] = {}
  end

  private

  # A push can also restart the API, while Netlify is building. So wait for it there.
  def fetch(address, tries = ENV["NETLIFY"] ? 7 : 1)
    ask(URI(address))
  rescue StandardError
    raise if (tries -= 1).zero?

    sleep 5
    retry
  end

  def ask(uri)
    response = Net::HTTP.start(uri.host, uri.port, use_ssl: uri.scheme == "https", open_timeout: 5, read_timeout: 5) do |http|
      http.get(uri.request_uri)
    end
    raise "the API answered #{response.code}" unless response.is_a?(Net::HTTPOK)

    JSON.parse(response.body)
  end

  def texts(lang)
    event = Date.iso8601(@edition.fetch("event_date"))
    {
      "event_date" => "#{DAYS[lang][event.wday]}#{lang == "de" ? ", dem " : " "}#{date(event, lang)}",
      "refund_before" => first_in_french(date(Date.iso8601(@edition.fetch("refund_before")), lang), lang),
      "participant" => price("participant", lang),
      "passenger" => price("passenger", lang),
    }
  end

  def date(day, lang)
    "#{day.day}#{"." if lang == "de"} #{MONTHS[lang][day.month - 1]} #{day.year}"
  end

  def first_in_french(text, lang)
    lang == "fr" ? text.sub(/\A1 /, "1er ") : text
  end

  # In English also in pounds, if the API has those: "€40 / £35". Not "(£35)", as it is a price of its own
  # and not a conversion.
  def price(who, lang)
    euros = euro(@edition.fetch("cost_per_#{who}"), lang)
    pounds = @edition["pounds"] if lang == "en"
    return euros unless pounds

    "#{euros} / £#{format("%.2f", pounds.fetch(who) / 100.0)}".gsub(".00", "")
  end

  def euro(cents, lang)
    amount = format("%.2f", cents / 100.0)
    return "€#{amount}" if lang == "en"

    amount = amount.tr(".", ",")
    lang == "nl" ? "€\u00a0#{amount}" : "#{amount}\u00a0€"
  end
end
