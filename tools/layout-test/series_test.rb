# frozen_string_literal: true

require_relative "helper"
require "time"
require "uri"

# 시리즈: front matter `series`로 묶고 _plugins/series.rb가 목록·글 정보를 만든다
class SeriesTest < Minitest::Test
  # 시리즈 이름 => 차례대로 정렬한 글(front matter)
  def series
    @series ||= posts.select { _1["series"] }.group_by { _1["series"] }.transform_values do |list|
      list.sort_by { [Time.parse(_1["date"].to_s), _1["series_order"].to_i] }
    end
  end

  def latest(list) = Time.parse(list.last["date"].to_s)

  def test_home_shows_most_recent_series_with_all_link
    expected = series.sort_by { |name, list| [latest(list), name] }.reverse.first(15).map(&:first)
    d = page("/")
    assert_equal expected, d.css(".series .series-list li a").map { _1.text.strip }
    all = d.at(".series h2 a")
    assert_equal "/series/", all["href"]
    assert_equal "전체 #{series.size}개", all.text.strip
  end

  # 좁은 화면에서는 7번째부터 숨긴다
  def test_home_series_trimmed_below_desktop
    assert_includes built_css, ".series.series-listli:nth-child(n+7){display:none"
  end

  def test_series_item_count_and_year
    name, list = series.first
    item = page("/series/").css(".series-list li").find { _1.at("a").text.strip == name }
    assert item, name
    assert_equal "#{list.size}편 · #{latest(list).year}", item.at("span").text.strip
  end

  def test_series_link_opens_ordered_list
    href = page("/series/").at(".series-list li a")["href"]
    d = page(URI.decode_www_form_component(href))
    name = d.at("h1.page-title").children.first.text.strip
    titles = d.css(".series-posts > li h3").map { _1.text.strip }
    assert_equal series[name].map { _1["title"] }, titles
    assert_includes d.at('meta[name="description"]')["content"], "#{name} 시리즈 #{series[name].size}편"
  end

  # 같은 시각에 올린 글은 series_order로 순서를 정한다(RAG 챗봇 Part.1~6)
  def test_same_time_posts_follow_series_order
    list = series.fetch("RAG 챗봇 구축")
    assert_equal list.map { _1["series_order"] }, (1..list.size).to_a
    d = post_page(list[2]["title"])
    assert_equal "#{list.size}편 중 3번째", d.at("article.post > .post-series span").text.strip
    assert_equal list[1]["title"], d.at(".post-series-nav__prev").text.sub("이전 편", "").strip
    assert_equal list[3]["title"], d.at(".post-series-nav__next").text.sub("다음 편", "").strip
  end

  def test_post_series_block_position_and_list
    name, list = series.max_by { _2.size }
    d = post_page(list.first["title"])
    kids = d.css("article.post > *").map { _1["class"].to_s.split.first || _1.name }
    assert_equal kids.index("post-series"), kids.index("h1") + 1
    assert_operator kids.index("content"), :<, kids.index("post-series-nav")
    nav = d.at(".post-series-nav")
    assert_equal name, nav.at(".post-series-nav__title a").text.strip
    assert_equal list.size, nav.css(".post-series-nav__list li").size
    assert_equal list.first["title"], nav.at("[aria-current='page']").text.strip
    assert_nil nav.at(".post-series-nav__prev")
    assert nav.at(".post-series-nav__next")
  end

  def test_post_without_series_has_no_block
    p = posts.find { !_1["series"] }
    d = post_page(p["title"])
    assert_nil d.at(".post-series")
    assert_nil d.at(".post-series-nav")
  end

  # 시리즈 값만 바꾼 커밋은 글 수정으로 치지 않는다
  def test_lastmod_ignores_series_lines
    assert_match(/series\|series_order/, File.read(File.join(ROOT, "_plugins/posts-lastmod-hook.rb")))
  end
end
