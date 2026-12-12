# 블로그 전체 레이아웃·색 리디자인 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Chirpy 기본 모양(왼쪽 사이드바 + 글 카드 목록)을 위쪽 메뉴 + "지식 베이스" 홈 + 소나무색 중립 팔레트로 바꾸고, 모든 페이지에 같은 기준을 적용한다.

**Architecture:** 저장소 안의 Chirpy 원본(`_layouts`, `_includes`, `_sass`, `_javascript`)을 직접 고친다. 색은 `_sass/themes`의 CSS 변수 8개로 정의하고 기존 Chirpy 변수를 그 변수에 연결한다. 홈의 주제 카드·알약 태그·시리즈는 `_data/home.yml`에서 고르고, 글 수와 최근 글은 빌드할 때 `site.categories`에서 센다. 검증은 프로덕션 빌드한 `_site`를 Nokogiri로 읽는 minitest와 브라우저 확인으로 한다.

**Tech Stack:** Jekyll 4 + Liquid, Dart Sass, Bootstrap 5(PurgeCSS로 줄인 `_sass/vendors/_bootstrap.scss`), Rollup으로 묶는 `_javascript` → `assets/js/dist/*.min.js`(저장소에 커밋됨), Ruby minitest + nokogiri(html-proofer 의존성으로 이미 설치됨).

**Spec:** `docs/design-system.md` (승인됨). 각 작업의 값은 이 문서의 절 번호로 가리킨다. 구현자는 계획과 함께 문서를 읽는다.

## Global Constraints

- 색 값은 `docs/design-system.md` 4.1 표 그대로. 컴포넌트 scss에 hex를 직접 쓰지 않고 `var(--…)`만 쓴다(테마 파일 제외).
- 그림자(`box-shadow`) 쓰지 않음. 구분은 `1px solid var(--border)`.
- 강조색은 링크, 현재 메뉴, 카테고리 태그, "전체 보기"류 링크, 포커스 테두리에만.
- 금지 문구·모양(2절 "실패로 볼 것"): 링크 끝 `→`, 슬로건, 안내 문구, 자간 넓힌 영문 대문자 라벨, 통계 타일, 이모지 아이콘.
- 글꼴은 Noto Sans KR 400/500/700 한 벌, 코드는 시스템 고정폭. 크기는 `rem`.
- 한글 줄바꿈: 본문 전체 `word-break: keep-all; overflow-wrap: anywhere`.
- 화면 폭 구간(7.8절): `< 520` 휴대폰 / `520–639` 넓은 휴대폰 / `640–1023` 태블릿 / `1024–1599` 넓은 화면 / `≥ 1600` 큰 화면. 목차 고정은 `≥ 1200`.
- 내용 최대 폭: 홈 1120px(≥1600px에서 1240px), 글 본문 760px.
- 움직임은 색·테두리 전환 150~200ms만. `prefers-reduced-motion: reduce`이면 전환 없음.
- 새 마크업은 이 계획에서 정의하는 자체 클래스만 쓴다. 새 Bootstrap 유틸리티 클래스를 추가하지 않는다(프로덕션 CSS는 PurgeCSS로 줄인 Bootstrap이라 새 클래스가 빠질 수 있음).
- `_javascript`를 고치면 `npm run build:js`로 `assets/js/dist/*.min.js`를 다시 만들어 같은 커밋에 넣는다.
- 커밋 메시지: 한 줄 `타입: 설명`, 설명은 한국어이고 한글 단어로 시작, 소괄호 스코프·트레일러 없음. 커밋 전 `node -v`가 22인지 확인(아니면 `nvm use 22`).
- 빌드는 `posts-lastmod-hook` 때문에 몇 분 걸린다. 테스트 실행은 백그라운드로 돌리고 끝나면 결과를 본다.

## Review Focus

1. **썸네일이 외부 URL이거나 `media_subpath` 없이 `image`만 있는 글** — 깨진 그림 없이 표시돼야 함. 경로 계산은 기존 `home.html`의 `src` 계산(`//` 포함 여부, `media_subpath` 붙이기)을 그대로 옮긴다. Task 3 테스트 `test_thumbnail_src_resolves`가 고정.
2. **`_data/home.yml`에 적은 카테고리가 실제로 없을 때**(오타, 카테고리 이름 변경) — 빌드가 실패하지 않고 그 카드/시리즈를 건너뛰어야 함. Task 3 `test_unknown_category_is_skipped`.
3. **고정 글(`pin: true`)·숨김 글(`hidden: true`)** — 홈 최근 글 순서와 "전체 N편" 수가 기존 규칙(고정 먼저, 숨김 제외)과 같아야 함. Task 3 `test_recent_count_excludes_hidden`.
4. **검색 열기/닫기를 키보드로만 할 때**(`/`, Esc, Tab) — 포커스가 입력창으로 가고, 닫으면 연 버튼으로 돌아와야 함. 입력창에 `/`를 칠 때는 단축키로 가로채지 않아야 함. Task 2 브라우저 확인 단계.
5. **긴 코드 블록·넓은 표가 있는 글을 360px에서 볼 때** — 페이지 전체 가로 스크롤 없이 그 블록 안에서만 스크롤. Task 4 브라우저 확인 단계.

---

## 파일 구조

| 파일 | 책임 | 작업 |
|---|---|---|
| `tools/layout-test/run.sh` | 프로덕션 빌드 후 테스트 실행 | 1 |
| `tools/layout-test/helper.rb` | `_site` 페이지 읽기, `_posts` front matter 읽기 | 1 |
| `tools/layout-test/*_test.rb` | 작업별 테스트 | 1~6 |
| `_sass/themes/_light.scss`, `_dark.scss` | 색 변수 8개 + 기존 변수 연결 | 1 |
| `_sass/abstracts/_variables.scss`, `_breakpoints.scss` | 글꼴, 폭 구간 | 1 |
| `_data/origin/cors.yml` | 웹폰트 주소 | 1 |
| `_includes/site-nav.html` (새) | 위쪽 메뉴 + 검색 줄 | 2 |
| `_data/nav.yml` (새) | 메뉴 항목 순서 | 2 |
| `_javascript/modules/layouts/nav.js` (새) | 모바일 메뉴 열기/닫기 | 2 |
| `_javascript/modules/components/search-display.js` | 검색 열기/닫기 | 2 |
| `_sass/layout/_nav.scss` (새), `_footer.scss` | 메뉴·푸터 모양 | 2 |
| `_data/home.yml` (새) | 주제 카드, 알약 태그, 시리즈 목록 | 3 |
| `_includes/post-row.html` (새) | 글 한 줄(홈·카테고리·태그 공용) | 3 |
| `_includes/home/topic-card.html`, `_includes/series-list.html` (새) | 주제 카드, 시리즈 목록 | 3 |
| `_layouts/home.html`, `_sass/pages/_home.scss` | 홈 | 3 |
| `_tabs/series.md`, `_layouts/series.html` (새) | 시리즈 페이지 | 3 |
| `_layouts/post.html`, `_sass/pages/_post.scss`, `_sass/layout/_panel.scss` | 글 페이지 | 4 |
| `_layouts/categories.html`, `category.html`, `tag.html`, `archives.html`, `page.html`, `_sass/pages/*` | 나머지 페이지 | 5 |
| 지울 파일 | `_includes/sidebar.html`, `topbar.html`, `update-list.html`, `_sass/layout/_sidebar.scss`, `_topbar.scss`, `_javascript/modules/layouts/sidebar.js`, `assets/css/custom-enhancements.scss`, `assets/js/custom-animations.js` | 2, 6 |

---

### Task 1: 테스트 틀, 색 변수, 글꼴, 사이트 언어

**Files:**
- Create: `tools/layout-test/run.sh`, `tools/layout-test/helper.rb`, `tools/layout-test/foundation_test.rb`, `tools/layout-test/contrast_test.rb`
- Modify: `_sass/themes/_light.scss`, `_sass/themes/_dark.scss`, `_sass/abstracts/_variables.scss`, `_sass/abstracts/_breakpoints.scss`, `_sass/base/_typography.scss`, `_data/origin/cors.yml`, `_config.yml`

**Interfaces:**
- Produces:
  - `tools/layout-test/run.sh [--no-build]`: 기본은 `JEKYLL_ENV=production bundle exec jekyll b -d _site` 후 `bundle exec ruby -Itools/layout-test -e 'Dir["tools/layout-test/*_test.rb"].sort.each { |f| require File.expand_path(f) }'`. `--no-build`면 빌드를 건너뜀. 실패 시 0이 아닌 종료 코드.
  - `helper.rb`: `page(path) -> Nokogiri::HTML::Document`(`"/"` → `_site/index.html`, `"/series/"` → `_site/series/index.html`), `posts -> Array<Hash>`(`_posts/**/*.md` front matter, `hidden: true` 제외, 키 `"title"`, `"categories"`, `"image"`, `"date"`, `"pin"`), `built_css -> String`(`_site/assets/css/jekyll-theme-chirpy.css` 내용, 소문자로).
  - CSS 변수: `--bg --surface --text --text-muted --border --chip --accent --accent-tint` (라이트·다크 둘 다).
  - Sass 폭 구간 mixin: `bp.phablet`(520), `bp.tablet`(640), `bp.desktop`(1024), `bp.wide`(1600). 기존 `sm md lg xl xxl xxxl`은 그대로 둔다(아직 쓰는 파일이 있음).

- [ ] **Step 1: 테스트 틀과 실패하는 테스트 쓰기**

`contrast_test.rb`는 빌드 없이 `_sass/themes/_light.scss`, `_dark.scss`에서 `--name: #xxxxxx;`를 읽어 WCAG 대비를 계산한다. 아래 쌍이 모두 4.5 이상이어야 한다.

```ruby
PAIRS = [%w[text bg], %w[text surface], %w[text-muted bg], %w[text-muted surface],
         %w[text-muted chip], %w[accent bg], %w[accent surface], %w[accent accent-tint]]
def test_light_pairs_meet_aa;  assert_pairs(:light); end
def test_dark_pairs_meet_aa;   assert_pairs(:dark);  end
def test_light_values_match_spec
  assert_equal "#2f6b55", token(:light, "accent"); assert_equal "#f6f6f6", token(:light, "bg")
end
def test_dark_values_match_spec
  assert_equal "#7cc2a4", token(:dark, "accent"); assert_equal "#141516", token(:dark, "bg")
end
```

`foundation_test.rb`:

```ruby
def test_html_lang_is_korean;   assert_equal "ko-KR", page("/").at("html")["lang"]; end
def test_noto_sans_kr_loaded
  assert page("/").css('link[rel="stylesheet"]').any? { |l| l["href"].include?("Noto+Sans+KR") }
end
def test_old_fonts_not_loaded;  refute_match(/Lato|Source\+Sans/, page("/").to_html); end
def test_keep_all_in_css;       assert_includes built_css, "word-break:keep-all"; end
```

- [ ] **Step 2: 실행해서 실패 확인**

Run: `bash tools/layout-test/run.sh`
Expected: `contrast_test` 값 테스트와 `foundation_test` 4개 FAIL(토큰 없음, `lang="en"`, Lato 로드).

- [ ] **Step 3: 구현**

- 테마 파일: 4.1 표의 8개 변수를 `@mixin styles` 맨 위에 추가. 기존 Chirpy 변수는 새 변수를 가리키게 바꾼다 — 최소한 `--main-bg: var(--bg)`, `--text-color: var(--text)`, `--heading-color: var(--text)`, `--text-muted-color: var(--text-muted)`, `--main-border-color: var(--border)`, `--link-color: var(--accent)`, `--link-underline-color: var(--accent)`, `--button-bg: var(--surface)`, `--btn-border-color: var(--border)`, `--card-bg: var(--surface)`, `--card-border-color: var(--border)`. 사이드바·토픽바·패널 전용 변수는 Task 6에서 지운다. 노션 탭 변수(`--notion-*`)는 값 그대로 둔다.
- `_data/origin/cors.yml` `webfonts:` → `https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700&display=swap`.
- `_variables.scss`: `$font-family-base`, `$font-family-heading` → `'Noto Sans KR', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif`.
- `_typography.scss`의 `body`에 keep-all 규칙과 `font-size: 1rem; line-height: 1.8`.
- `_config.yml` `lang: ko-KR`.

- [ ] **Step 4: 실행해서 통과 확인**

Run: `bash tools/layout-test/run.sh`
Expected: 이 작업의 테스트 전부 PASS. `npm run lint:scss` 통과.

- [ ] **Step 5: 커밋**

```bash
git add tools/layout-test _sass _data/origin/cors.yml _config.yml
git commit -m "style: 소나무색 중립 팔레트와 Noto Sans KR 적용, 사이트 언어 한국어로 변경"
```

---

### Task 2: 위쪽 메뉴, 검색, 푸터 (사이드바·오른쪽 패널 제거)

**Files:**
- Create: `_includes/site-nav.html`, `_data/nav.yml`, `_javascript/modules/layouts/nav.js`, `_sass/layout/_nav.scss`, `tools/layout-test/nav_test.rb`
- Modify: `_layouts/default.html`, `_includes/footer.html`, `_includes/search-results.html`, `_javascript/modules/components/search-display.js`, `_javascript/modules/layouts.js`, `_javascript/{commons,home,categories,page,post,misc}.js`, `_sass/layout/_index.scss`, `_sass/layout/_footer.scss`, `_sass/pages/_search.scss`
- Delete: `_includes/sidebar.html`, `_includes/topbar.html`, `_includes/update-list.html`, `_sass/layout/_sidebar.scss`, `_sass/layout/_topbar.scss`, `_javascript/modules/layouts/sidebar.js`

**Interfaces:**
- Consumes: Task 1의 CSS 변수와 `bp.*` mixin.
- Produces:
  - `_data/nav.yml`: `- { title: 홈, url: / }`, `주제 /categories/`, `시리즈 /series/`, `아카이브 /archives/`, `소개 /about/` 순서의 리스트.
  - DOM: `header#site-nav` 안에 `a.site-nav__brand`(MINJI BLOG), `nav#nav-menu > a.site-nav__link`(현재 페이지에 `aria-current="page"`), `button#search-trigger`, `button#mode-toggle`(기존 id 유지, `aria-label="라이트/다크 모드 전환"`), `button#nav-toggle`(`aria-controls="nav-menu" aria-expanded="false" aria-label="메뉴"`). 그 아래 숨겨진 `div#search-bar`에 `input#search-input`(placeholder "글 검색"), `button#search-cancel`(취소).
  - 검색 여는 버튼은 모두 `data-search-open` 속성을 가진다(Task 3의 홈 검색창도 이 속성 사용).
  - `initNav()` (`nav.js`): `#nav-toggle` 클릭 시 `aria-expanded` 토글 + `body[data-nav-open]` 토글, Esc·메뉴 링크 클릭·640px 이상으로 넓어질 때 닫기.
  - `displaySearch()`: `[data-search-open]` 클릭 또는 `/` 키(포커스가 입력 요소에 없을 때) → `#search-bar` 보이고 `#search-input` 포커스, 검색 결과 영역 표시. 취소 버튼 또는 Esc → 닫고 결과 비우고 연 버튼으로 포커스 복귀. 입력 내용에 따라 결과/힌트 전환하는 기존 동작은 유지.
  - 레이아웃 래퍼: `div.site-container`(내용 최대 폭은 페이지별 클래스가 정함), 오른쪽 패널 `aside#panel-wrapper`는 `layout.panel_includes`가 있을 때만 출력.
  - `#cursor`에 `aria-hidden="true"`.

- [ ] **Step 1: 실패하는 테스트 쓰기** (`nav_test.rb`, 대상 페이지 `/`, `/categories/`, `/about/`, 글 하나)

```ruby
PAGES = ["/", "/categories/", "/archives/", "/about/"]
def test_nav_on_every_page
  PAGES.each { |p| assert page(p).at("header#site-nav"), p }
end
def test_nav_items_in_order
  labels = page("/").css("#nav-menu a.site-nav__link").map { _1.text.strip }
  assert_equal %w[홈 주제 시리즈 아카이브 소개], labels
end
def test_current_item_marked
  assert_equal "주제", page("/categories/").at('#nav-menu [aria-current="page"]').text.strip
end
def test_no_sidebar_or_old_panel
  doc = page("/"); assert_nil doc.at("#sidebar"); assert_nil doc.at("#topbar-wrapper"); assert_nil doc.at("#panel-wrapper")
end
def test_menu_button_accessible
  b = page("/").at("#nav-toggle"); assert_equal "nav-menu", b["aria-controls"]; assert_equal "false", b["aria-expanded"]
end
def test_search_controls
  doc = page("/"); assert doc.at("#search-trigger[data-search-open]"); assert_equal "글 검색", doc.at("#search-input")["placeholder"]
end
def test_footer_links
  hrefs = page("/").css("footer a").map { _1["href"] }
  assert hrefs.any? { _1.include?("github.com/") }; assert hrefs.any? { _1.start_with?("mailto:") }; assert hrefs.any? { _1.end_with?("feed.xml") }
end
def test_cursor_hidden_from_screen_readers; assert_equal "true", page("/").at("#cursor")["aria-hidden"]; end
```

- [ ] **Step 2: 실행해서 실패 확인** — Run: `bash tools/layout-test/run.sh` / Expected: `nav_test` 전부 FAIL.

- [ ] **Step 3: 구현**

- `default.html`: `sidebar.html`·`topbar.html` include와 `update-list`·`trending-tags` 패널을 빼고 `{% include site-nav.html lang=lang %}`를 `<body>` 바로 아래에 둔다. `main`, `tail_includes`, 푸터, `search-results.html`, `back-to-top`, `notification`, `script_includes`, `search-loader`, 커서는 유지.
- 푸터(8절): 저작권 줄, GitHub · 메일 · RSS 링크(`_data/contact.yml`과 `site.github.username`·`site.social.email`에서 만든 기존 사이드바 하단 링크 로직을 옮김, 아이콘은 `aria-hidden="true"`), 테마 출처 줄.
- `search-results.html`의 힌트는 `trending-tags.html`을 그대로 쓴다.
- 모양: 7.1절과 8절 "위쪽 메뉴"(높이 56px, `--surface`, 아래 테두리, `position: sticky; top: 0`). 640px 미만은 메뉴 링크를 숨기고 `#nav-toggle`을 보여 주며, 열리면 메뉴가 헤더 아래로 세로로 펼쳐진다. 버튼은 모두 44×44px 이상. `html { scroll-padding-top: 72px; }`.
- 모든 JS 진입 파일에서 `initSidebar` 대신 `initNav`를 부른다. `npm run build:js`.

- [ ] **Step 4: 테스트 통과 확인** — Run: `bash tools/layout-test/run.sh` / Expected: PASS. `npm run lint:scss` 통과.

- [ ] **Step 5: 브라우저 확인** (`bundle exec jekyll s`로 띄우고 내장 브라우저로)

- 360px: 햄버거로 메뉴 열고 닫힘, Esc로 닫힘, `aria-expanded` 값이 바뀜.
- 1280px: `/` 키 → 입력창 포커스, 입력 중 `/` 문자는 그대로 입력됨, Esc → 닫히고 검색 버튼에 포커스, Tab 순서가 로고 → 메뉴 → 검색 → 모드 전환.
- 모드 전환 버튼으로 라이트/다크가 바뀜.

- [ ] **Step 6: 커밋**

```bash
git add -A _includes _layouts _data/nav.yml _javascript assets/js/dist _sass tools/layout-test
git commit -m "feat: 사이드바를 위쪽 메뉴로 바꾸고 검색과 푸터 링크 정리"
```

---

### Task 3: 홈과 시리즈 페이지

**Files:**
- Create: `_data/home.yml`, `_includes/post-row.html`, `_includes/home/topic-card.html`, `_includes/series-list.html`, `_tabs/series.md`, `_layouts/series.html`, `tools/layout-test/home_test.rb`
- Modify: `_layouts/home.html`, `_sass/pages/_home.scss`, `_sass/pages/_index.scss`(필요하면 `_series.scss` 추가)

**Interfaces:**
- Consumes: Task 2의 `[data-search-open]`, `.site-container`.
- Produces:
  - helper.rb에 추가 없음. `post_page(title)`은 Task 4에서 추가.
  - `_data/home.yml` 형식:
    ```yaml
    chips: [RAG, LangGraph, AWS, Django, Machine Learning, GitHub Actions]
    topics:
      - { name: AI, categories: [AI], subtopics: [Machine Learning, LangChain, LangGraph, RAG] }
      - { name: Backend, categories: [Backend], subtopics: [Django, Spring Cloud] }
      - { name: Cloud · DevOps, categories: [Cloud, DevOps], subtopics: [AWS, GitHub Actions] }
      - { name: Python · Data, categories: [Python, Data], subtopics: [Pandas, NumPy, SQL] }
    series:
      - { title: LangGraph 워크플로와 에이전트, category: LangGraph }
      - { title: AWS 서비스 종류와 사용 예시, category: AWS }
      - { title: RAG · 문서 검색, category: RAG }
    ```
  - 카테고리 URL은 `_layouts/categories.html`과 같은 식: `/categories/{{ name | slugify | url_encode }}/`.
  - 주제 카드 글 수 = `categories`에 든 각 카테고리의 `site.categories[c]` 글을 합친 뒤 중복 제거한 수. "최근"은 그중 날짜가 가장 늦은 글. 카드 링크 대상은 `categories`의 첫 카테고리.
  - `site.categories`에 없는 이름은 카드·알약·시리즈 모두 건너뛴다(빌드 오류 없음).
  - `{% include post-row.html post=post %}`: `article.post-row` 안에 (썸네일이 있으면) `a.post-row__thumb > img`, `h3 > a`(제목), `p.post-row__desc`, `p.post-row__meta`(날짜 `datetime.html` + 마지막 카테고리 `a.cat-tag`). 썸네일 `src`는 기존 `home.html`의 계산을 그대로 옮긴다. 이미지에 `loading="lazy"`, `width`/`height`(16:9).
  - `{% include series-list.html %}`: `ul.series-list > li > a`(제목) + `span`("15편 · 2026").

- [ ] **Step 1: 실패하는 테스트 쓰기** (`home_test.rb`; 기대 수치는 `helper.rb`의 `posts`로 계산)

```ruby
def test_hero_copy
  d = page("/"); assert_equal "박민지의 기술 블로그", d.at(".home-hero h1").text.strip
  assert_equal "Backend, Cloud, AI를 공부하며 정리한 글을 올립니다.", d.at(".home-hero p").text.strip
end
def test_home_search_opens_site_search
  b = page("/").at(".home-search[data-search-open]"); assert_includes b.text, "글 검색"; assert_equal "/", b.at("kbd").text
end
def test_chips; assert_equal 6, page("/").css(".home-chips a").size; end
def test_topic_cards_count_and_numbers
  cards = page("/").css(".topic-card"); assert_equal 4, cards.size
  ai = posts.count { |p| Array(p["categories"]).include?("AI") }
  assert_equal "#{ai}편", cards.first.at(".topic-card__count").text.strip
  cards.each { |c| assert c.at(".topic-card__latest a"), "최근 글 링크" }
end
def test_recent_list_first_page
  rows = page("/").css(".recent .post-row"); assert_equal 10, rows.size
end
def test_recent_count_excludes_hidden
  assert_equal "전체 #{posts.size}편", page("/").at(".recent h2 a").text.strip
end
def test_thumbnail_only_for_posts_with_image
  page("/").css(".post-row").each do |r|
    title = r.at("h3").text.strip; has = posts.find { _1["title"] == title }&.dig("image")
    assert_equal !!has, !!r.at(".post-row__thumb img"), title
  end
end
def test_thumbnail_src_resolves
  page("/").css(".post-row__thumb img").each do |img|
    src = img["src"]; next if src.start_with?("http")
    assert File.exist?(File.join("_site", src)), src
  end
end
def test_series_on_home; assert_equal 3, page("/").css(".series-list li").size; end
def test_unknown_category_is_skipped   # 카드·시리즈 include가 출력 전에 site.categories에 있는지 확인하는지 소스로 고정
  %w[_includes/home/topic-card.html _includes/series-list.html].each { assert_match(/site\.categories\[/, File.read(_1), _1) }
end
def test_second_page_list_only
  d = page("/page2/"); assert_nil d.at(".home-hero"); assert_nil d.at(".topic-card"); assert d.css(".post-row").size > 0
end
def test_no_arrows_on_home; refute_includes page("/").at("main").text, "→"; end
def test_series_page
  d = page("/series/"); assert_equal 3, d.css(".series-list li").size
  assert_equal "시리즈", d.at('#nav-menu [aria-current="page"]').text.strip
end
```

`test_unknown_category_is_skipped`를 더 확실히 하려면 Step 4에서 `_data/home.yml`에 `- { title: 없는 시리즈, category: NoSuchCategory }`를 잠깐 넣고 빌드가 성공하는지, 시리즈가 3개로 나오는지 확인한 뒤 되돌린다.

- [ ] **Step 2: 실행해서 실패 확인** — Run: `bash tools/layout-test/run.sh` / Expected: `home_test` FAIL.

- [ ] **Step 3: 구현**

- `home.html`: 기존 고정 글·페이지 계산(맨 위 Liquid)은 그대로 두고 출력 부분만 바꾼다. `paginator.page == 1`이면 7.2절 1~5번(소개 `.home-hero`, `.home-search` 버튼, `.home-chips`, `section.topics`, `div.home-split > section.recent + section.series`), 2쪽부터는 `section.recent`의 목록만. 페이지 넘김은 기존 `post-paginator.html`.
- 섹션 제목과 링크 문구: "주제" + "카테고리 전체"(→ `/categories/`), "최근 글" + "전체 N편"(→ `/archives/`), "시리즈".
- 모양: 8절 표와 7.8절 구간. 승인 시안 `home-responsive.html`과 같은 규칙 — 주제 카드 `< 520` 1열이고 `.topic-card__latest` 숨김, `520+` 2열, `1024+` 4열 / `.home-split` `1024+`에서 `2fr 1fr` / 글 설명 `< 520` 숨김, 썸네일 폭 `< 520` 88px 그 외 112px, 썸네일은 글 부분과 같은 줄 위쪽 정렬 / 알약 태그 `< 520` 한 줄 가로 스크롤, 그 외 줄바꿈 가운데 정렬 / 홈 제목 26 → 30(640+) → 34px(1024+), 짧은 문장은 `text-wrap: balance` / 홈 내용 최대 폭 1120px, `1600+`에서 1240px, 좌우 여백 16 → 24(640+) → 32px(1024+).
- `_tabs/series.md`: `layout: series`, `title: 시리즈`, `icon: fas fa-layer-group`, `order: 5`(메뉴 순서는 `_data/nav.yml`이 정하므로 order는 겹치지만 않으면 됨). `series.html`은 `page` 레이아웃 안에 `series-list.html` 하나.

- [ ] **Step 4: 테스트 통과 확인** — Run: `bash tools/layout-test/run.sh` / Expected: PASS. 없는 카테고리 임시 확인(Step 1 끝 문단) 후 되돌림.

- [ ] **Step 5: 브라우저 확인** — 360, 416, 520, 640, 816, 1024, 1366×768, 1920×1080에서 홈이 시안과 같은 배치이고 `document.documentElement.scrollWidth === innerWidth`.

- [ ] **Step 6: 커밋**

```bash
git add _data/home.yml _includes _layouts _tabs/series.md _sass tools/layout-test
git commit -m "feat: 홈을 주제·최근 글·시리즈 구성으로 바꾸고 시리즈 페이지 추가"
```

---

### Task 4: 글 페이지

**Files:**
- Modify: `_layouts/post.html`, `_includes/toc.html`, `_sass/pages/_post.scss`, `_sass/layout/_panel.scss`, `_sass/base/_base.scss`(코드 블록·표 넘침)
- Create: `tools/layout-test/post_test.rb`

**Interfaces:**
- Consumes: Task 3의 `a.cat-tag` 모양, Task 2의 `#panel-wrapper` 조건부 출력.
- Produces: `article.post` 안 순서 `nav.post-breadcrumb` → `h1` → (`p.post-desc`) → `div.post-meta`(날짜 · 읽는 시간 · 조회수 · `a.cat-tag`) → (`figure.post-cover > img + figcaption`) → `div.content` → 태그 → 공유. 이전/다음·관련 글·댓글은 기존 `tail_includes` 그대로.

- [ ] **Step 1: 실패하는 테스트 쓰기**

테스트용 글 두 편을 `posts`에서 고른다: `image`가 있는 첫 글(`with_image`)과 없는 첫 글(`without_image`). helper.rb에 `post_page(title) -> Nokogiri::HTML::Document`를 추가한다(`_site/posts/**/index.html` 중 `article h1` 글자가 제목과 같은 파일).

```ruby
def test_breadcrumb_links_categories
  p = without_image; crumbs = post_page(p["title"]).css(".post-breadcrumb a").map { _1.text.strip }
  assert_equal ["홈", *Array(p["categories"])], crumbs
end
def test_cover_after_meta_with_caption
  d = post_page(with_image["title"]); kids = d.css("article.post > *").to_a
  meta = kids.index { _1.matches?(".post-meta") }; cover = kids.index { _1.matches?("figure.post-cover") }
  assert cover; assert_equal meta + 1, cover
  fig = kids[cover]
  assert_equal with_image.dig("image", "alt").to_s, fig.at("figcaption")&.text.to_s.strip if with_image.dig("image", "alt")
end
def test_no_cover_without_image; assert_nil post_page(without_image["title"]).at("figure.post-cover"); end
def test_toc_only_in_panel
  pnl = post_page(without_image["title"]).at("#panel-wrapper"); assert pnl.at("#toc-wrapper"); assert_nil pnl.at(".post-tail-wrapper, #access-lastmod, #access-tags")
end
```

- [ ] **Step 2: 실행해서 실패 확인** — Expected: FAIL.

- [ ] **Step 3: 구현** — 7.4절. 본문 폭 최대 760px, `≥ 1200`에서만 오른쪽 목차 `position: sticky; top: 72px`, 그보다 좁으면 기존 `#toc-bar`/`#toc-popup`. 좌우 여백 16/24/32px(7.8절). `pre`, `table`을 감싸는 블록은 `overflow-x: auto`, `main`은 `min-width: 0`. 다크 모드 이미지 밝기 규칙(`--content-img-filter`) 유지. 기존 제목 아래 작성자 줄은 뺀다(1인 블로그).

- [ ] **Step 4: 테스트 통과 확인** — Expected: PASS.

- [ ] **Step 5: 브라우저 확인** — 긴 코드 블록과 표가 있는 글을 360px에서 열어 페이지 가로 스크롤이 없고 블록만 스크롤되는지, 1440px에서 목차가 고정되고 목차 링크로 이동해도 제목이 메뉴에 가리지 않는지, Notion 탭 블록이 키보드로 동작하는지.

- [ ] **Step 6: 커밋**

```bash
git add _layouts/post.html _includes/toc.html _sass tools/layout-test
git commit -m "feat: 글 페이지 머리 구성과 목차 배치 새 디자인으로 변경"
```

---

### Task 5: 주제·카테고리·태그·아카이브·소개·404·검색 결과

**Files:**
- Modify: `_layouts/categories.html`, `_layouts/category.html`, `_layouts/tag.html`, `_layouts/archives.html`, `_layouts/page.html`, `_tabs/about.md`(필요할 때만), `assets/404.html`, `_includes/search-loader.html`, `_sass/pages/_categories.scss`, `_category-tag.scss`, `_archives.scss`, `_search.scss`, `_tags.scss`
- Create: `tools/layout-test/pages_test.rb`

**Interfaces:**
- Consumes: `post-row.html`(Task 3), `a.cat-tag`.

- [ ] **Step 1: 실패하는 테스트 쓰기**

```ruby
def test_categories_lists_top_and_sub
  d = page("/categories/"); groups = d.css(".category-group")
  assert_includes groups.map { _1.at("h2 a").text.strip }, "AI"
  ai = groups.find { _1.at("h2 a").text.strip == "AI" }; assert_includes ai.css(".category-group__subs a").map { _1.text.strip }, "LangGraph"
  assert_nil d.at(".card")   # 카드 대신 구분선 목록
end
def test_category_page_uses_post_rows
  assert page("/categories/langgraph/").css(".post-row").size > 0
end
def test_tag_page_uses_post_rows
  tag_dir = Dir["_site/tags/*/index.html"].first; assert Nokogiri::HTML(File.read(tag_dir)).css(".post-row").size > 0
end
def test_archives_grouped_by_year
  years = page("/archives/").css(".archive-year h2").map { _1.text[/\d{4}/] }
  assert_equal years.uniq, years; assert_includes years, "2026"
end
def test_about_has_avatar; assert page("/about/").at("img.about-avatar"); end
def test_404_uses_site_nav; assert page("/404.html").at("header#site-nav"); end
def test_search_result_template_has_no_card_classes
  refute_includes File.read("_includes/search-loader.html"), "card"
end
```

- [ ] **Step 2: 실행해서 실패 확인** — Expected: FAIL.
- [ ] **Step 3: 구현** — 7.6절. 카테고리 펼침용 `category-collapse.js`를 더 쓰지 않으면 `categories.js` 진입에서 빼고 `npm run build:js`. 소개 페이지 프로필 사진은 `site.avatar`. 검색 결과 한 줄은 `post-row`와 같은 모양(제목, 카테고리, 요약).
- [ ] **Step 4: 테스트 통과 확인** — Expected: PASS.
- [ ] **Step 5: 커밋**

```bash
git add _layouts _tabs assets/404.html _includes/search-loader.html _javascript assets/js/dist _sass tools/layout-test
git commit -m "feat: 카테고리·태그·아카이브·소개 페이지 새 디자인 적용"
```

---

### Task 6: 알림 상자·코드 색, 움직임, 정리, 전체 검증

**Files:**
- Modify: `_sass/base/_syntax.scss`, `_sass/base/_base.scss`(prompt 상자, 포커스, 전환), `_sass/themes/_light.scss`, `_dark.scss`(안 쓰는 변수 삭제), `_includes/head.html`(지운 파일 참조 확인), `_sass/vendors/_bootstrap.scss`(재생성)
- Delete: `assets/css/custom-enhancements.scss`, `assets/js/custom-animations.js`
- Create: `tools/layout-test/cleanup_test.rb`

- [ ] **Step 1: 실패하는 테스트 쓰기**

```ruby
def test_removed_files_gone
  %w[assets/css/custom-enhancements.scss assets/js/custom-animations.js _includes/sidebar.html _includes/topbar.html].each { refute File.exist?(_1), _1 }
end
def test_no_box_shadow_in_new_styles
  %w[_sass/layout/_nav.scss _sass/pages/_home.scss _sass/pages/_post.scss].each { refute_match(/box-shadow:\s*(?!none)/, File.read(_1), _1) }
end
def test_reduced_motion_rule; assert_match(/prefers-reduced-motion:\s*reduce/, built_css); end
def test_focus_visible_rule;  assert_includes built_css, ":focus-visible"; end
def test_no_hex_in_components
  Dir["_sass/{layout,pages,components}/*.scss"].each { refute_match(/#[0-9a-fA-F]{3,6}\b/, File.read(_1), _1) }
end
```

- [ ] **Step 2: 실행해서 실패 확인** — Expected: FAIL.
- [ ] **Step 3: 구현** — 4.2절 알림 상자(채도 낮춘 의미 색, 대비 4.5:1 — 새 값은 `contrast_test.rb`의 `PAIRS`에 추가), 9절 포커스(`:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px }`)와 움직임, 10절 정리. 사이드바·토픽바·패널 전용 변수와 그 규칙 삭제. `npm run build:css`로 Bootstrap 재생성, `npm run build:js`.
- [ ] **Step 4: 테스트·검사 통과 확인**

Run: `bash tools/layout-test/run.sh && bash tools/test.sh && npm run lint:scss`
Expected: 모두 통과(`tools/test.sh`는 배포 워크플로와 같은 htmlproofer 검사).

- [ ] **Step 5: 전체 브라우저 확인** (12절)

라이트·다크 각각, 홈 / 썸네일 있는 글 / 없는 글 / 주제 / 카테고리 하나 / 아카이브 / 소개 / 시리즈를 360 · 416 · 520 · 640 · 816 · 1024px과 1366×768 · 1920×1080 · 2560×1440 · 3440×1440에서 확인. 각 폭에서 `scrollWidth === innerWidth`. 키보드만으로 메뉴, 검색, 탭 블록, 목차 이동. 결과(문제와 고친 것)를 작업 보고에 적는다.

- [ ] **Step 6: 커밋**

```bash
git add -A _sass _includes assets tools/layout-test
git commit -m "chore: 쓰지 않는 스타일·스크립트 정리와 포커스·움직임 규칙 추가"
```
