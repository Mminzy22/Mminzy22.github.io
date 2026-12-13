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

  # 본문(body) 규칙 자체가 한글 줄바꿈 설정을 갖고 있어야 한다.
  # (topbar 등 다른 곳의 keep-all로는 통과하지 못하게 body{...} 블록만 본다.)
  def test_keep_all_in_css
    blocks = built_css.scan(/(?:\A|[}\s,])body\{([^{}]*)\}/).flatten
    assert blocks.any? { |b| b.include?("word-break:keep-all") && b.include?("overflow-wrap:anywhere") },
           "body rule must contain word-break:keep-all and overflow-wrap:anywhere"
  end
end
