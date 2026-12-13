# frozen_string_literal: true
#
# front matter의 `series: "이름"`으로 시리즈를 묶는다.
#
# - 시리즈마다 /series/<이름>/ 페이지를 만든다(1편부터 차례로).
# - site.data["series_index"]: 시리즈 목록. 마지막 글이 최근인 시리즈부터.
#   각 항목은 name, url, count, latest(마지막 글 날짜), group(마지막 글의 첫 카테고리).
# - 글마다 page.series_info: name, url, index(몇 번째), total, posts([{title,url}]),
#   prev / next({title,url} 또는 nil).
#
# 순서는 date, 같은 시각이면 series_order(없으면 0), 그다음 파일 이름이다.
# 글 객체를 서로 넣지 않고 제목·주소만 넣는다. 글 데이터가 서로를 가리키면
# jsonify 같은 필터가 끝없이 돈다.

module BlogSeries
  class SeriesPage < Jekyll::PageWithoutAFile
    def initialize(site, name, slug, posts)
      super(site, site.source, File.join("series", slug), "index.html")
      data["layout"] = "series-detail"
      data["title"] = name
      data["posts"] = posts
      # 검색 결과에 나올 설명. 없으면 사이트 기본 설명이 들어간다
      data["description"] = "#{name} 시리즈 #{posts.size}편을 1편부터 차례로 모은 목록입니다."
    end
  end

  class Generator < Jekyll::Generator
    safe true
    priority :low

    def generate(site)
      groups = site.posts.docs
        .reject { |post| post.data["hidden"] == true }
        .select { |post| series_name(post) }
        .group_by { |post| series_name(post) }

      index = groups.map do |name, posts|
        posts = posts.sort_by { |post| [post.date, post.data["series_order"].to_i, post.basename] }
        page = SeriesPage.new(site, name, Jekyll::Utils.slugify(name), posts)
        site.pages << page

        link = ->(post) { post && { "title" => post.data["title"], "url" => post.url } }
        list = posts.map(&link)

        posts.each_with_index do |post, i|
          post.data["series_info"] = {
            "name" => name,
            "url" => page.url,
            "index" => i + 1,
            "total" => posts.size,
            "posts" => list,
            "prev" => i.positive? ? link.call(posts[i - 1]) : nil,
            "next" => link.call(posts[i + 1])
          }
        end

        {
          "name" => name,
          "url" => page.url,
          "count" => posts.size,
          "latest" => posts.last.date,
          "group" => Array(posts.last.data["categories"]).first || "기타"
        }
      end

      site.data["series_index"] = index.sort_by { |s| [s["latest"], s["name"]] }.reverse
    end

    private

    def series_name(post)
      name = post.data["series"]
      name.is_a?(String) && !name.strip.empty? ? name.strip : nil
    end
  end
end
