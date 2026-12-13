# frozen_string_literal: true

require_relative "helper"

class PagesTest < Minitest::Test
  def test_categories_lists_top_and_sub
    d = page("/categories/")
    groups = d.css(".category-group")
    assert_includes groups.map { _1.at("h2 a").text.strip }, "AI"
    ai = groups.find { _1.at("h2 a").text.strip == "AI" }
    assert_includes ai.css(".category-group__subs a").map { _1.text.strip }, "LangGraph"
    assert_nil d.at(".card") # 카드 대신 구분선 목록
  end

  def test_category_groups_have_slug_ids
    groups = page("/categories/").css(".category-group")
    groups.each { |g| refute_empty g["id"].to_s }
    assert_includes groups.map { _1["id"] }, "ai"
    assert_equal groups.size, groups.map { _1["id"] }.uniq.size
  end

  def test_category_page_uses_post_rows
    assert page("/categories/langgraph/").css(".post-row").size > 0
  end

  def test_tag_page_uses_post_rows
    tag_dir = Dir[File.join(SITE, "tags/*/index.html")].first
    assert Nokogiri::HTML(File.read(tag_dir)).css(".post-row").size > 0
  end

  def test_archives_grouped_by_year
    years = page("/archives/").css(".archive-year h2").map { _1.text[/\d{4}/] }
    assert_equal years.uniq, years
    assert_includes years, "2026"
  end

  def test_about_has_avatar
    assert page("/about/").at("img.about-avatar")
  end

  def test_404_uses_site_nav
    assert page("/404.html").at("header#site-nav")
  end

  def test_search_result_template_has_no_card_classes
    refute_includes File.read(File.join(ROOT, "_includes/search-loader.html")), "card"
  end

  def test_page_titles_always_visible
    refute_includes built_css, "h1.dynamic-title"
    %w[/categories/ /archives/ /series/ /about/].each do |path|
      assert page(path).at("h1.page-title"), "#{path} 제목"
    end
  end

  def test_no_lato_in_page_styles
    refute_includes File.read(File.join(ROOT, "_sass/pages/_archives.scss")), "Lato"
  end

  # 태그는 메뉴에 없으므로 주제 페이지 끝에서 전체 목록으로 간다
  def test_categories_links_all_tags
    link = page("/categories/").at(".category-more a")
    assert_equal "/tags/", link["href"]
    refute page("/").css("#nav-menu a").map { _1["href"] }.include?("/tags/")
  end

  def test_categories_js_has_no_collapse
    refute_includes File.read(File.join(ROOT, "assets/js/dist/categories.min.js")), "category-trigger"
  end

  # RSS로 새 글을 모으는 검색엔진(네이버 등)이 놓치지 않게 최근 20편을 담는다
  def test_feed_has_twenty_entries
    assert_equal 20, File.read(File.join(SITE, "feed.xml")).scan("<entry>").size
  end
end
