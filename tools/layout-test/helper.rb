# frozen_string_literal: true

require "minitest/autorun"
require "nokogiri"
require "yaml"
require "date"

ROOT = File.expand_path("../..", __dir__)
SITE = File.join(ROOT, "_site")

# "/" -> _site/index.html, "/series/" -> _site/series/index.html
def page(path)
  rel = path.sub(%r{\A/}, "")
  file = File.join(SITE, rel)
  file = File.join(file, "index.html") if rel.empty? || rel.end_with?("/")
  Nokogiri::HTML(File.read(file))
end

# _posts/**/*.md의 front matter (hidden: true 제외)
def posts
  Dir[File.join(ROOT, "_posts/**/*.md")].filter_map do |f|
    m = File.read(f).match(/\A---\s*\n(.*?)\n---\s*(\n|\z)/m)
    next unless m

    fm = YAML.safe_load(m[1], permitted_classes: [Date, Time], aliases: true) || {}
    next if fm["hidden"] == true

    fm.slice("title", "categories", "image", "date", "pin", "series", "series_order")
  end
end

# 빌드된 CSS를 소문자 문자열로 돌려준다. 압축 여부와 상관없이 비교할 수 있게
# 공백을 모두 제거한다(예: "word-break:keep-all").
def built_css
  File.read(File.join(SITE, "assets/css/jekyll-theme-chirpy.css")).downcase.gsub(/\s+/, "")
end

# 제목이 같은 글의 빌드 결과 페이지(_site/posts/**/index.html)
def post_page(title)
  @post_pages ||= {}
  @post_pages[title] ||= begin
    file = Dir[File.join(SITE, "posts/**/index.html")].find do |f|
      Nokogiri::HTML(File.read(f)).at("article h1")&.text.to_s.strip == title.to_s.strip
    end
    raise "글 페이지를 찾지 못함: #{title}" unless file

    Nokogiri::HTML(File.read(file))
  end
end
