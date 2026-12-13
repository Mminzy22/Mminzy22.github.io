# frozen_string_literal: true

require_relative "helper"

class PostTest < Minitest::Test
  def with_image = posts.find { _1["image"] }
  def without_image = posts.find { !_1["image"] }

  def test_breadcrumb_links_categories
    p = without_image
    crumbs = post_page(p["title"]).css(".post-breadcrumb a").map { _1.text.strip }
    assert_equal ["홈", *Array(p["categories"])], crumbs
  end

  def test_article_child_order
    d = post_page(without_image["title"])
    names = d.css("article.post > *").map { _1.name + (_1["class"] ? ".#{_1["class"].split.first}" : "") }
    assert_equal "nav.post-breadcrumb", names.first
    assert_equal "h1", names[1]
    assert_operator names.index("div.post-meta"), :<, names.index("div.content")
  end

  def test_no_author_line
    assert_nil post_page(without_image["title"]).at("article.post .post-meta em a[href*='github']")
    refute_includes post_page(without_image["title"]).at("article.post .post-meta").text, "작성자"
  end

  def test_meta_has_category_tag
    d = post_page(without_image["title"])
    tag = d.at("article.post .post-meta a.cat-tag")
    assert tag
    assert_equal Array(without_image["categories"]).last, tag.text.strip
  end

  def test_meta_date_format
    d = post_page(without_image["title"])
    assert_match(/\A\d{4}\.\d{2}\.\d{2}\z/, d.at("article.post .post-meta time").text.strip)
  end

  def test_cover_after_meta_with_caption
    p = with_image
    d = post_page(p["title"])
    kids = d.css("article.post > *").to_a
    meta = kids.index { _1.matches?(".post-meta") }
    cover = kids.index { _1.matches?("figure.post-cover") }
    assert cover, "썸네일이 있는 글에 figure.post-cover"
    assert_equal meta + 1, cover
    alt = p.dig("image", "alt")
    assert_equal alt.to_s, kids[cover].at("figcaption")&.text.to_s.strip if alt
  end

  def test_no_cover_without_image
    assert_nil post_page(without_image["title"]).at("figure.post-cover")
  end

  def test_toc_only_in_panel
    pnl = post_page(without_image["title"]).at("#panel-wrapper")
    assert pnl.at("#toc-wrapper")
    assert_nil pnl.at(".post-tail-wrapper, #access-lastmod, #access-tags")
  end

  def test_post_css_rules
    css = built_css
    assert_includes css, "scroll-padding-top"
    assert_includes css, "max-width:760px"
  end

  def test_giscus_mounts_in_tail_wrapper
    src = File.read(File.join(ROOT, "_includes/comments/giscus.html"))
    assert_includes src, "getElementById('tail-wrapper')"
    refute_includes src, "querySelector('footer')"
    # 빌드된 글에는 댓글 스크립트가 있고, tail-wrapper는 footer 앞(본문 열 안)에 있다
    d = post_page(without_image["title"])
    assert d.at("#tail-wrapper.tail-post")
    assert_includes d.to_s, "tail-wrapper"
    assert_nil d.at("footer").ancestors("#tail-wrapper").first
  end

  # 글 끝에는 라이선스 문구와 SNS 공유 없이 링크 복사 버튼만 둔다
  def test_tail_has_only_copy_link
    tail = post_page(without_image["title"]).at(".post-tail-bottom")
    assert_nil tail.at(".license-wrapper")
    assert tail.at("#copy-link")
    assert_empty tail.css(".share-icons a")
    assert_includes built_css, ".post-tail-bottom{justify-content:flex-end"
  end

  def test_post_nav_buttons_use_palette_not_bootstrap_blue
    css = built_css
    %w[--bs-btn-hover-bg --bs-btn-active-bg --bs-btn-hover-border-color --bs-btn-active-border-color].each do |v|
      assert_match(/\.post-navigation\.btn\{[^}]*#{Regexp.escape(v)}:/, css, v)
    end
    refute_match(/\.post-navigation[^{]*\{[^}]*(whitesmoke|:gray)/, css)
    %w[--toc-highlight --btn-share-hover-color].each do |v|
      assert_match(/#{Regexp.escape(v)}:var\(--accent\)/, css, v)
    end
  end

  def test_scroll_padding_accounts_for_toc_bar_below_xl
    css = built_css
    # nav 56px + toc-bar 3rem + 16px
    assert_match(/html:has\(#toc-bar\)\{scroll-padding-top:calc\(56px\+3rem\+16px\)/, css)
  end
end
