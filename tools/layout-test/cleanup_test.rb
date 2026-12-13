# frozen_string_literal: true

require_relative "helper"

# Task 6: 정리, 포커스·움직임 규칙, 알림 상자 색
class CleanupTest < Minitest::Test
  def src(path) = File.read(File.join(ROOT, path))

  def test_removed_files_gone
    %w[assets/css/custom-enhancements.scss assets/js/custom-animations.js
       _includes/sidebar.html _includes/topbar.html
       _javascript/modules/components/category-collapse.js].each do |f|
      refute File.exist?(File.join(ROOT, f)), f
    end
  end

  def test_no_box_shadow_in_new_styles
    %w[_sass/layout/_nav.scss _sass/pages/_home.scss _sass/pages/_post.scss
       assets/css/notion-extras.css].each do |f|
      refute_match(/box-shadow:\s*(?!none)\S/, src(f), f)
    end
  end

  def test_reduced_motion_rule = assert_match(/prefers-reduced-motion:\s*reduce/, File.read(File.join(SITE, "assets/css/jekyll-theme-chirpy.css")).gsub(/\s+/, ""))
  def test_focus_visible_rule = assert_includes built_css, ":focus-visible"

  # 컴포넌트 scss에는 속성 값에 hex를 직접 쓰지 않는다(id 선택자는 제외)
  def test_no_hex_in_components
    Dir[File.join(ROOT, "_sass/{layout,pages,components,base,abstracts}/*.scss")].each do |f|
      code = File.read(f).gsub(%r{/\*.*?\*/}m, "")
      refute_match(/^\s*[a-z-]+:[^;{}]*#[0-9a-fA-F]{3,8}\b/, code, f)
    end
  end

  def test_notion_extras_uses_tokens
    css = src("assets/css/notion-extras.css")
    refute_match(/^\s*[a-z-]+:[^;{}]*#[0-9a-fA-F]{3,8}\b/, css.gsub(%r{/\*.*?\*/}m, "").gsub(/--notion-[a-z-]+:[^;]*;/, ""))
    refute_match(/transform:/, css)
  end

  def test_no_lato
    %w[_sass/components/_popups.scss _sass/base/_typography.scss].each { refute_match(/Lato/, src(_1), _1) }
  end

  def test_dead_sidebar_styles_removed
    sass = Dir[File.join(ROOT, "_sass/**/*.scss")].map { File.read(_1) }.join("\n")
    %w[--sidebar- --topbar- $sidebar-width %sidebar-links #access-lastmod .access hide-border-bottom dynamic-title].each do |s|
      refute_includes sass, s, s
    end
  end

  def test_legacy_vars_gone_from_new_styles
    %w[_sass/pages/_post.scss _sass/pages/_home.scss].each do |f|
      refute_match(/--main-bg|--main-border-color|--text-color/, src(f), f)
    end
  end

  def test_single_nav_height_variable
    assert_match(/\$nav-height/, src("_sass/abstracts/_variables.scss"))
    Dir[File.join(ROOT, "_sass/{layout,pages,components,base}/*.scss")].each do |f|
      refute_match(/\b56px\b/, src(f.sub("#{ROOT}/", "")), f) unless f.end_with?("_variables.scss")
    end
  end

  def test_callout_vars_defined
    %w[tip info warning danger].each do |k|
      %w[light dark].each do |m|
        t = src("_sass/themes/_#{m}.scss")
        assert_match(/--prompt-#{k}-bg:\s*#/, t, "#{m} #{k}")
        assert_match(/--prompt-#{k}-icon-color:\s*#/, t, "#{m} #{k}")
      end
    end
  end

  def test_post_breadcrumb_label_from_locale
    refute_includes src("_layouts/post.html"), 'aria-label="경로"'
    assert_includes src("_data/locales/ko-KR.yml"), "breadcrumb"
  end

  def test_no_empty_class_attribute_on_home_page_two
    page("/").css("[class='']").each { flunk "empty class attribute: #{_1.name}" }
  end

  # media-url include는 값을 그대로 출력하므로 capture하지 않으면 글 머리에 주소가 글자로 새어 나온다
  def test_no_stray_text_in_post_head
    art = post_page("Kickytime – Cognito 회원가입·로그인").at("article.post")
    stray = art.children.select(&:text?).map { _1.text.strip }.reject(&:empty?)
    assert_empty stray
  end

  def test_alt_lang_removed
    refute_match(/^alt_lang:/, src("_config.yml"))
    assert_equal "ko-KR", page("/").at("html")["lang"]
  end
end
