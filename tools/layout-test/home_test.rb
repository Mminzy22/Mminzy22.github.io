# frozen_string_literal: true

require_relative "helper"

class HomeTest < Minitest::Test
  def test_hero_copy
    d = page("/")
    assert_equal "박민지의 기술 블로그", d.at(".home-hero h1").text.strip
    assert_equal "Backend, Cloud, AI를 공부하며 정리한 글을 올립니다.", d.at(".home-hero p").text.strip
  end

  def test_home_search_opens_site_search
    b = page("/").at(".home-search[data-search-open]")
    assert_includes b.text, "글 검색"
    assert_equal "/", b.at("kbd").text
    assert_equal "button", b.name
  end

  def test_chips
    assert_equal 6, page("/").css(".home-chips a").size
  end

  def test_topic_cards_count_and_numbers
    cards = page("/").css(".topic-card")
    assert_equal 4, cards.size
    ai = posts.count { |p| Array(p["categories"]).include?("AI") }
    assert_equal "#{ai}편", cards.first.at(".topic-card__count").text.strip
    cards.each { |c| assert c.at(".topic-card__latest a"), "최근 글 링크" }
  end

  def test_recent_list_first_page
    assert_equal 10, page("/").css(".recent .post-row").size
  end

  def test_recent_count_excludes_hidden
    assert_equal "전체 #{posts.size}편", page("/").at(".recent h2 a").text.strip
  end

  def test_thumbnail_only_for_posts_with_image
    page("/").css(".post-row").each do |r|
      title = r.at("h3").text.strip
      has = posts.find { _1["title"] == title }&.dig("image")
      assert_equal !!has, !!r.at(".post-row__thumb img"), title
    end
  end

  def test_thumbnail_src_resolves
    page("/").css(".post-row__thumb img").each do |img|
      src = img["src"]
      next if src.start_with?("http")

      assert File.exist?(File.join("_site", src)), src
    end
  end

  def test_series_on_home
    assert_equal 3, page("/").css(".series-list li").size
  end

  # 카드·시리즈 include가 출력 전에 site.categories에 있는지 확인하는지 소스로 고정
  def test_unknown_category_is_skipped
    %w[_includes/home/topic-card.html _includes/series-list.html].each do |f|
      assert_match(/site\.categories\[/, File.read(File.join(ROOT, f)), f)
    end
  end

  def test_second_page_list_only
    d = page("/page2/")
    assert_nil d.at(".home-hero")
    assert_nil d.at(".topic-card")
    assert d.css(".post-row").size > 0
  end

  def test_no_arrows_on_home
    refute_includes page("/").at("main").text, "→"
  end

  def test_series_page
    d = page("/series/")
    assert_equal 3, d.css(".series-list li").size
    assert_equal "시리즈", d.at('#nav-menu [aria-current="page"]').text.strip
  end
end
