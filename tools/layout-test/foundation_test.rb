# frozen_string_literal: true

require_relative "helper"

class FoundationTest < Minitest::Test
  def test_html_lang_is_korean
    assert_equal "ko-KR", page("/").at("html")["lang"]
  end

  def test_noto_sans_kr_loaded
    assert page("/").css('link[rel="stylesheet"]').any? { |l| l["href"].to_s.include?("Noto+Sans+KR") }
  end

  def test_old_fonts_not_loaded
    refute_match(/Lato|Source\+Sans/, page("/").to_html)
  end

  def test_keep_all_in_css
    assert_includes built_css, "word-break:keep-all"
  end
end
