# frozen_string_literal: true

require_relative "helper"

class NavTest < Minitest::Test
  PAGES = ["/", "/categories/", "/archives/", "/about/"].freeze

  def test_nav_on_every_page
    PAGES.each { |p| assert page(p).at("header#site-nav"), p }
  end

  def test_nav_items_in_order
    labels = page("/").css("#nav-menu a.site-nav__link").map { _1.text.strip }
    assert_equal %w[홈 주제 시리즈 아카이브 소개], labels
  end

  def test_brand
    assert_equal "MINJI BLOG", page("/").at("a.site-nav__brand").text.strip
  end

  def test_current_item_marked
    assert_equal "주제", page("/categories/").at('#nav-menu [aria-current="page"]').text.strip
  end

  def test_no_sidebar_or_old_panel
    doc = page("/")
    assert_nil doc.at("#sidebar")
    assert_nil doc.at("#topbar-wrapper")
    assert_nil doc.at("#panel-wrapper")
  end

  def test_post_keeps_toc_panel
    post = Dir[File.join(SITE, "posts/*/index.html")].first
    skip "no built post" unless post
    assert Nokogiri::HTML(File.read(post)).at("#panel-wrapper"), post
  end

  def test_menu_button_accessible
    b = page("/").at("#nav-toggle")
    assert_equal "nav-menu", b["aria-controls"]
    assert_equal "false", b["aria-expanded"]
    assert_equal "메뉴", b["aria-label"]
  end

  def test_search_controls
    doc = page("/")
    assert doc.at("#search-trigger[data-search-open]")
    assert_equal "글 검색", doc.at("#search-input")["placeholder"]
    assert doc.at("#search-bar[hidden] #search-cancel")
  end

  def test_mode_toggle
    assert_equal "라이트/다크 모드 전환", page("/").at("#mode-toggle")["aria-label"]
  end

  def test_site_container
    assert page("/").at("div.site-container")
  end

  def test_footer_links
    hrefs = page("/").css("footer a").map { _1["href"] }
    assert(hrefs.any? { _1.include?("github.com/") })
    assert(hrefs.any? { _1.start_with?("mailto:") })
    assert(hrefs.any? { _1.end_with?("feed.xml") })
  end

  def test_cursor_hidden_from_screen_readers
    assert_equal "true", page("/").at("#cursor")["aria-hidden"]
  end
end
