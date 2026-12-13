#!/usr/bin/env node

/**
 * Notion 데이터베이스에서 상태가 "완료"인 페이지를 가져와서
 * Jekyll 포스트 형식으로 변환하여 _posts 폴더에 저장하는 스크립트
 */

import { Client } from '@notionhq/client';
import { NotionToMarkdown } from 'notion-to-md';
import { writeFile, readFile, mkdir, stat, readdir, unlink } from 'fs/promises';
import { existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { execSync } from 'child_process';
import { postProcess, fetchLinkPreview, renderLinkCard } from './notion-postprocess.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = join(__dirname, '..');
const POSTS_DIR = join(REPO_ROOT, '_posts');

// 환경 변수에서 Notion 설정 가져오기
const NOTION_TOKEN = process.env.NOTION_TOKEN;
const NOTION_DATABASE_ID = process.env.NOTION_DATABASE_ID;

if (!NOTION_TOKEN || !NOTION_DATABASE_ID) {
  console.error('❌ 환경 변수가 설정되지 않았습니다:');
  console.error('   NOTION_TOKEN: ', NOTION_TOKEN ? '✓' : '✗');
  console.error('   NOTION_DATABASE_ID: ', NOTION_DATABASE_ID ? '✓' : '✗');
  process.exit(1);
}

// Notion 클라이언트 초기화
const notion = new Client({ auth: NOTION_TOKEN });
const n2m = new NotionToMarkdown({ notionClient: notion });

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

let tabGroupSeq = 0;

// Notion 탭은 공개 API 에 정식 타입이 없어 'tab' 으로만 온다.
// 이 블록은 개별 탭이 아니라 탭 묶음 전체의 컨테이너이고,
// 자식 하나하나가 탭이다(제목은 자식의 rich_text, 내용은 그 자식의 하위 블록).
n2m.setCustomTransformer('tab', async (block) => {
  try {
    const { results } = await notion.blocks.children.list({
      block_id: block.id,
      page_size: 100
    });
    if (results.length === 0) return false;

    const group = `notion-tabs-${++tabGroupSeq}`;
    const heads = [];
    const panels = [];

    for (const [index, child] of results.entries()) {
      const data = child[child.type] || {};
      const title =
        (data.rich_text || []).map((item) => item.plain_text).join('').trim() ||
        `탭 ${index + 1}`;

      let body = '';
      if (child.has_children) {
        const mdBlocks = await n2m.pageToMarkdown(child.id);
        body = (n2m.toMarkdownString(mdBlocks).parent || '').trim();
      }

      const checked = index === 0 ? ' checked="checked"' : '';
      heads.push(
        `<input type="radio" name="${group}" id="${group}-${index}"${checked} />\n` +
          `<label for="${group}-${index}">${escapeHtml(title)}</label>`
      );
      panels.push(`<div class="notion-tab-panel" markdown="1">\n\n${body}\n\n</div>`);
    }

    return `<div class="notion-tabs" markdown="1">\n${heads.join('\n')}\n${panels.join('\n')}\n</div>\n\n`;
  } catch (error) {
    console.warn(`   ⚠️  탭 변환 실패, 기본 처리로 대체: ${error.message}`);
    return false;
  }
});

// 기본 변환은 링크 글자를 'bookmark' 라는 타입 이름으로 넣어 읽기 나쁘다.
n2m.setCustomTransformer('bookmark', async (block) => {
  const content = block.bookmark;
  if (!content?.url) return false;

  const caption = (content.caption || []).map((item) => item.plain_text).join('').trim();
  const fallback = `[${caption || content.url}](${content.url})\n\n`;

  // 링크의 Open Graph 정보를 읽어 카드로 만든다. 실패하면 단순 링크로 둔다.
  try {
    const preview = await fetchLinkPreview(content.url);
    if (caption) preview.title = caption;
    return `${renderLinkCard(content.url, preview)}\n\n`;
  } catch (error) {
    console.warn(`   ⚠️  링크 정보를 읽지 못해 단순 링크로 대체(${error.message}): ${content.url.slice(0, 60)}`);
    return fallback;
  }
});

// 기본 변환은 Notion 캡션을 alt 로만 넣어 화면에 보이지 않는다.
// Chirpy 는 이미지 다음 줄의 기울임을 캡션으로 표시하므로 그 형태로 만든다.
n2m.setCustomTransformer('image', async (block) => {
  const content = block.image;
  if (!content) return false;

  const caption = (content.caption || []).map((item) => item.plain_text).join('').trim();
  if (!caption) return false; // 캡션이 없으면 기본 동작에 맡긴다

  const url = content.type === 'external' ? content.external?.url : content.file?.url;
  if (!url) return false;

  // 대괄호는 마크다운 링크 문법을 깨므로 정리한다
  const alt = caption.replace(/\r?\n/g, ' ').replace(/[[\]]/g, '');

  return `![${alt}](${url})\n_${alt}_\n\n`;
});

// 동영상 플랫폼 URL 에서 Chirpy 임베드에 필요한 ID 를 뽑는다
function parseVideoEmbed(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }

  const host = parsed.hostname.replace(/^www\./, '');
  const segments = parsed.pathname.split('/').filter(Boolean);

  if (host === 'youtu.be') {
    return segments[0] ? { platform: 'youtube', id: segments[0] } : null;
  }

  if (host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com')) {
    const v = parsed.searchParams.get('v');
    if (v) return { platform: 'youtube', id: v };
    // /embed/ID, /shorts/ID, /live/ID
    if (['embed', 'shorts', 'live'].includes(segments[0]) && segments[1]) {
      return { platform: 'youtube', id: segments[1] };
    }
    return null;
  }

  if (host.endsWith('twitch.tv') && segments[0] === 'videos' && segments[1]) {
    return { platform: 'twitch', id: segments[1] };
  }

  if (host.endsWith('bilibili.com') && segments[0] === 'video' && segments[1]) {
    return { platform: 'bilibili', id: segments[1] };
  }

  return null;
}

// Liquid 인자는 작은따옴표로 감싸므로 안쪽 작은따옴표를 정리한다
function liquidTitle(caption) {
  const text = (caption || []).map((item) => item.plain_text).join('').trim();
  return text ? ` title='${text.replace(/'/g, '’')}'` : '';
}

// Notion 의 동영상/임베드 블록을 Chirpy 임베드로 바꾼다.
// 기본 변환은 단순 링크라 재생기가 나오지 않는다.
const videoTransformer = async (block) => {
  const content = block[block.type];
  if (!content) return false;

  // 업로드한 동영상 파일: src 의 임시 URL 은 후처리에서 파일로 교체된다
  if (content.type === 'file' && content.file?.url) {
    return `{% include embed/video.html src='${content.file.url}'${liquidTitle(content.caption)} %}\n\n`;
  }

  const url = content.type === 'external' ? content.external?.url : content.url;
  if (!url) return false;

  const embed = parseVideoEmbed(url);
  if (!embed) return false; // 아는 플랫폼이 아니면 기본 동작(링크)에 맡긴다

  return `{% include embed/${embed.platform}.html id='${embed.id}' %}\n\n`;
};

n2m.setCustomTransformer('video', videoTransformer);
n2m.setCustomTransformer('embed', videoTransformer);

// notion-to-md 는 오디오 블록을 처리하지 않아 내용이 사라진다.
// Chirpy 의 오디오 임베드로 바꿔준다. src 의 임시 URL 은 후처리에서 파일로 교체된다.
n2m.setCustomTransformer('audio', async (block) => {
  const content = block.audio;
  if (!content) return false;

  const url = content.type === 'external' ? content.external?.url : content.file?.url;
  if (!url) return false;

  const caption = (content.caption || []).map((item) => item.plain_text).join('').trim();
  // Liquid 인자는 작은따옴표로 감싸므로 안쪽 작은따옴표를 정리한다
  const title = caption ? ` title='${caption.replace(/'/g, '\u2019')}'` : '';

  return `{% include embed/audio.html src='${url}'${title} %}\n\n`;
});

// Notion 의 신기능(예: 탭)은 공개 API 에 블록 타입이 없어 'unsupported' 로 온다.
// 기본 변환기는 이런 블록을 빈 문자열로 만들어 내용이 조용히 사라진다.
// 최소한 안쪽 내용은 살리고, 로그로 알려서 눈치챌 수 있게 한다.
n2m.setCustomTransformer('unsupported', async (block) => {
  console.warn(`   ⚠️  API 가 지원하지 않는 블록 발견 (id: ${block.id})`);

  if (!block.has_children) {
    console.warn('      └ 하위 내용이 없어 건너뜁니다');
    return false;
  }

  try {
    const mdBlocks = await n2m.pageToMarkdown(block.id);
    const md = (n2m.toMarkdownString(mdBlocks).parent || '').trim();

    if (!md) {
      console.warn('      └ 하위 내용을 읽지 못했습니다');
      return false;
    }

    console.warn('      └ 하위 내용은 살려서 이어붙입니다 (구조는 유지되지 않음)');
    return `${md}\n\n`;
  } catch (error) {
    console.warn(`      └ 하위 내용 조회 실패: ${error.message}`);
    return false;
  }
});

// Notion 에 나중에 생긴 "제목 4"는 notion-to-md 가 몰라서 제목 표시(####) 없이
// 평범한 문단 글자로 내보낸다. 서식은 살리려고 문단 변환기를 빌려 쓰고 #### 를 붙인다.
n2m.setCustomTransformer('heading_4', async (block) => {
  const { rich_text, is_toggleable } = block.heading_4;
  const text = (
    await n2m.blockToMarkdown({
      ...block,
      type: 'paragraph',
      has_children: false,
      paragraph: { rich_text }
    })
  ).trim();

  if (!text) return false;

  // 토글 제목이면 안쪽 내용을 제목 아래에 펼쳐 둔다
  let nested = '';
  if (is_toggleable && block.has_children) {
    const mdBlocks = await n2m.pageToMarkdown(block.id);
    nested = (n2m.toMarkdownString(mdBlocks).parent || '').trim();
  }

  return `#### ${text}\n\n${nested ? `${nested}\n\n` : ''}`;
});

// Notion 콜아웃 이모지 → Chirpy prompt 종류
const PROMPT_BY_EMOJI = {
  '💡': 'tip',
  '🌟': 'tip',
  '✅': 'tip',
  'ℹ️': 'info',
  '📌': 'info',
  '📘': 'info',
  '📝': 'info',
  '⚠️': 'warning',
  '🚧': 'warning',
  '❗': 'danger',
  '❌': 'danger',
  '🚨': 'danger',
  '⛔': 'danger'
};

// 기본 변환에서는 콜아웃과 인용이 똑같은 인용구로 나와 구분되지 않는다.
// 콜아웃만 Chirpy prompt 로 바꿔서 둘을 시각적으로 분리한다.
n2m.setCustomTransformer('callout', async (block) => {
  try {
    const { rich_text, icon } = block.callout;

    // 굵게·링크 같은 서식을 살리려고 문단 블록인 척해서 기본 변환기를 재사용한다
    const paragraph = await n2m.blockToMarkdown({
      ...block,
      type: 'paragraph',
      has_children: false,
      paragraph: { rich_text }
    });

    let nested = '';
    if (block.has_children) {
      const mdBlocks = await n2m.pageToMarkdown(block.id);
      nested = (n2m.toMarkdownString(mdBlocks).parent || '').trim();
    }

    const content = [paragraph.trim(), nested].filter(Boolean).join('\n\n');
    if (!content) return false;

    const quoted = content
      .split('\n')
      .map((line) => (line.trim() ? `> ${line}` : '>'))
      .join('\n');

    const emoji = icon && icon.type === 'emoji' ? icon.emoji : null;
    const kind = PROMPT_BY_EMOJI[emoji] || 'info';

    return `${quoted}\n{: .prompt-${kind} }\n\n`;
  } catch (error) {
    console.warn(`   ⚠️  콜아웃 변환 실패, 기본 처리로 대체: ${error.message}`);
    return false;
  }
});

// notion-to-md 는 컬럼을 세로로 이어붙이기만 하므로, 좌우 배치를 유지하도록 직접 변환한다.
// 문자열이 아닌 값을 반환하면 기본 동작으로 넘어간다.
n2m.setCustomTransformer('column_list', async (block) => {
  try {
    const { results } = await notion.blocks.children.list({ block_id: block.id, page_size: 100 });
    const columns = [];

    for (const column of results) {
      const mdBlocks = await n2m.pageToMarkdown(column.id);
      const md = (n2m.toMarkdownString(mdBlocks).parent || '').trim();
      if (md) {
        columns.push(`<div class="notion-column" markdown="1">\n\n${md}\n\n</div>`);
      }
    }

    if (columns.length === 0) return false;
    return `<div class="notion-columns" markdown="1">\n${columns.join('\n')}\n</div>\n\n`;
  } catch (error) {
    console.warn(`   ⚠️  컬럼 변환 실패, 기본 처리로 대체: ${error.message}`);
    return false;
  }
});

/**
 * 파일명에서 위험 문자를 제거하고 slug 생성
 */
function createSlug(title) {
  return title
    .trim()
    .replace(/[\/\\:*?"<>|]/g, '-') // 위험 문자 제거
    .replace(/\s+/g, '-') // 공백을 하이픈으로
    .replace(/-+/g, '-') // 연속된 하이픈을 하나로
    .replace(/^-|-$/g, '') // 앞뒤 하이픈 제거
    .toLowerCase();
}

/**
 * 날짜를 KST(+0900) 기준으로 포맷팅
 */
function formatDate(dateString) {
  const date = new Date(dateString);
  // KST는 UTC+9
  const kstOffset = 9 * 60; // 분 단위
  const utc = date.getTime() + (date.getTimezoneOffset() * 60000);
  const kst = new Date(utc + (kstOffset * 60000));
  
  const year = kst.getFullYear();
  const month = String(kst.getMonth() + 1).padStart(2, '0');
  const day = String(kst.getDate()).padStart(2, '0');
  const hours = String(kst.getHours()).padStart(2, '0');
  const minutes = String(kst.getMinutes()).padStart(2, '0');
  const seconds = String(kst.getSeconds()).padStart(2, '0');
  
  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds} +0900`;
}

/**
 * 날짜에서 YYYY-MM-DD 형식 추출
 */
function getDatePrefix(dateString) {
  const date = new Date(dateString);
  const kstOffset = 9 * 60;
  const utc = date.getTime() + (date.getTimezoneOffset() * 60000);
  const kst = new Date(utc + (kstOffset * 60000));
  
  const year = kst.getFullYear();
  const month = String(kst.getMonth() + 1).padStart(2, '0');
  const day = String(kst.getDate()).padStart(2, '0');
  
  return `${year}-${month}-${day}`;
}

/**
 * Notion 속성에서 값 추출
 */
function getPropertyValue(page, propertyName, propertyType) {
  const prop = page.properties[propertyName];
  if (!prop) return null;

  switch (propertyType) {
    // Notion 은 서식이 바뀔 때마다 글자를 조각으로 나누므로 모든 조각을 잇는다
    case 'title':
      return (prop.title || []).map((item) => item.plain_text).join('');
    case 'rich_text':
      return (prop.rich_text || []).map((item) => item.plain_text).join('');
    case 'date':
      return prop.date?.start || null;
    case 'created_time':
      // created_time은 ISO 8601 문자열 형식
      return prop.created_time ? new Date(prop.created_time).toISOString() : null;
    case 'multi_select':
      return prop.multi_select?.map(item => item.name) || [];
    case 'checkbox':
      return prop.checkbox || false;
    case 'select':
      return prop.select?.name || null;
    case 'status':
      return prop.status?.name || null;
    default:
      return null;
  }
}

const MEDIA_ROOT = 'assets/img';

/**
 * 삭제된 글이 쓰던 미디어 폴더가 고아가 됐는지 확인해 알려준다.
 *
 * 시리즈물은 여러 글이 한 폴더를 공유하므로 자동 삭제는 하지 않는다.
 * 정리는 사람이 확인하고 하도록 보고만 한다.
 */
async function reportOrphanMedia(removedSubpaths) {
  if (removedSubpaths.length === 0) return;

  // 남아 있는 글들이 참조하는 경로 수집
  const stillUsed = new Set();
  for (const name of await readdir(POSTS_DIR)) {
    if (!name.endsWith('.md')) continue;
    const raw = await readFile(join(POSTS_DIR, name), 'utf-8');
    const found = raw.match(/^media_subpath:\s*(.+)$/m);
    if (found) stillUsed.add(found[1].trim().replace(/\/+$/, ''));
  }

  const orphans = [];
  for (const subpath of new Set(removedSubpaths)) {
    if (stillUsed.has(subpath)) continue;

    const dir = join(REPO_ROOT, subpath.replace(/^\//, ''));
    if (!existsSync(dir)) continue;

    const files = await readdir(dir);
    let bytes = 0;
    for (const f of files) {
      try {
        bytes += (await stat(join(dir, f))).size;
      } catch {
        // 하위 디렉터리 등은 무시
      }
    }
    orphans.push({ subpath, count: files.length, bytes });
  }

  if (orphans.length === 0) return;

  console.log('\n📂 참조가 사라진 미디어 폴더 (자동 삭제하지 않음):');
  for (const o of orphans) {
    console.log(`   ${o.subpath}  —  파일 ${o.count}개, ${(o.bytes / 1024).toFixed(0)}KB`);
  }
  console.log('   확인 후 필요 없으면 직접 지우세요.');
}


/**
 * Notion 의 "미디어 경로" 속성을 실제 경로로 정규화한다.
 *
 * 앞의 /assets/img/ 는 고정이므로 폴더 이름만 적어도 되고,
 * 전체 경로를 적어도(기존 글 호환) 그대로 인정한다.
 * 비워두면 글마다 슬러그 이름의 폴더를 쓴다.
 */
function resolveMediaSubpath(declared, slug) {
  const value = (declared || '').trim().replace(/^\/+|\/+$/g, '');

  if (!value) return `/${MEDIA_ROOT}/${slug}`;
  if (value === MEDIA_ROOT || value.startsWith(`${MEDIA_ROOT}/`)) return `/${value}`;

  return `/${MEDIA_ROOT}/${value}`;
}

/**
 * 파일명·경로 결정에 필요한 값만 먼저 추출
 */
function getPostIdentity(page) {
  return {
    title: getPropertyValue(page, '파일명', 'title') || 'Untitled',
    dateStr: getPropertyValue(page, '생성 일시', 'created_time')
  };
}

/**
 * YAML 큰따옴표 문자열로 감싼다.
 * JSON 문자열은 YAML 큰따옴표 문자열과 문법이 같아서 ", \, 줄바꿈이 들어 있어도 안전하다.
 */
function yamlString(value) {
  return JSON.stringify(String(value));
}

/**
 * Front matter 생성
 */
function generateFrontMatter(page, options = {}) {
  const title = getPropertyValue(page, '파일명', 'title') || 'Untitled';
  const author = getPropertyValue(page, '작성자', 'rich_text') || 'mminzy22';
  const dateStr = getPropertyValue(page, '생성 일시', 'created_time');
  const description = getPropertyValue(page, '설명', 'rich_text') || '';
  const categories = getPropertyValue(page, '카테고리', 'multi_select') || [];
  const tags = getPropertyValue(page, '태그', 'multi_select') || [];
  const pin = getPropertyValue(page, 'pin', 'checkbox') || false;
  // 시리즈(선택 속성). 값이 있을 때만 front matter에 넣는다
  const series = (getPropertyValue(page, '시리즈', 'select') || '').trim();
  // mermaid/math 는 본문을 보고 판단한다. 두 라이브러리 모두 1MB 급이라
  // 실제로 쓰지 않는 글에서 켜두면 방문자가 헛되이 내려받게 된다.
  // 본문 분석 결과가 없을 때만 Notion 체크박스를 쓴다.
  const mermaid = options.features
    ? options.features.mermaid
    : getPropertyValue(page, 'mermaid', 'checkbox') || false;
  const math = options.features
    ? options.features.math
    : getPropertyValue(page, 'math', 'checkbox') || false;
  
  // 이미지 관련 속성 (선택사항)
  // 정규화는 호출부에서 끝내고 여기서는 받은 값만 쓴다
  const mediaSubpath = options.mediaSubpath || null;
  // 본문 최상단 "썸네일" 섹션이 우선하고, 없으면 Notion 속성을 쓴다
  const imagePath =
    options.thumbnail?.path || getPropertyValue(page, '이미지 경로', 'rich_text') || null;
  const imageAlt =
    options.thumbnail?.alt || getPropertyValue(page, '이미지 설명', 'rich_text') || null;

  const date = dateStr ? formatDate(dateStr) : new Date().toISOString();

  const frontMatter = {
    title: yamlString(title),
    author,
    date,
    categories: categories.length > 0 ? categories : [],
    tags: tags.length > 0 ? tags : [],
    description: yamlString(description),
    pin,
    mermaid,
    math
  };

  // YAML 형식으로 변환
  let yaml = '---\n';
  yaml += `title: ${frontMatter.title}\n`;
  yaml += `author: ${frontMatter.author}\n`;
  yaml += `date: ${frontMatter.date}\n`;
  yaml += `categories: ${JSON.stringify(frontMatter.categories)}\n`;
  yaml += `tags: ${JSON.stringify(frontMatter.tags)}\n`;
  yaml += `description: ${frontMatter.description}\n`;
  yaml += `pin: ${frontMatter.pin}\n`;
  yaml += `mermaid: ${frontMatter.mermaid}\n`;
  yaml += `math: ${frontMatter.math}\n`;
  if (series) {
    yaml += `series: ${yamlString(series)}\n`;
  }
  
  // 미디어 경로가 있으면 추가 (null, 빈 문자열, 공백만 있는 경우 제외)
  if (mediaSubpath && mediaSubpath.trim()) {
    yaml += `media_subpath: ${mediaSubpath.trim()}\n`;
  }
  
  // 이미지 정보가 있으면 추가 (null, 빈 문자열, 공백만 있는 경우 제외)
  if (imagePath && imagePath.trim()) {
    yaml += `image:\n`;
    yaml += `  path: ${imagePath.trim()}\n`;
    if (imageAlt && imageAlt.trim()) {
      yaml += `  alt: ${yamlString(imageAlt.trim())}\n`;
    }
  }
  
  yaml += '---\n';

  return { frontMatter: yaml, title, dateStr };
}

/**
 * Git에서 파일의 마지막 커밋 시간 가져오기
 */
function getGitLastCommitTime(filepath) {
  try {
    // Git 저장소인지 확인
    const gitDir = join(__dirname, '..', '.git');
    if (!existsSync(gitDir)) {
      return null;
    }

    // 파일의 마지막 커밋 시간 가져오기 (Unix timestamp)
    const result = execSync(
      `git log -1 --format=%ct -- "${filepath}"`,
      { cwd: join(__dirname, '..'), encoding: 'utf-8' }
    ).trim();

    if (!result) {
      return null;
    }

    return parseInt(result) * 1000; // 밀리초로 변환
  } catch (error) {
    // 파일이 Git에 없거나 에러 발생 시 null 반환
    return null;
  }
}

// 변환기가 제대로 다루는 블록 타입. 여기 없는 타입이 나오면 출력이 깨질 수 있다.
const KNOWN_BLOCK_TYPES = new Set([
  'paragraph', 'heading_1', 'heading_2', 'heading_3', 'heading_4',
  'bulleted_list_item', 'numbered_list_item', 'to_do', 'toggle',
  'code', 'quote', 'callout', 'divider', 'equation',
  'image', 'video', 'audio', 'file', 'pdf',
  'bookmark', 'embed', 'link_preview', 'link_to_page',
  'table', 'table_row', 'column_list', 'column', 'synced_block', 'tab',
  'child_page', 'child_database', 'breadcrumb', 'table_of_contents', 'template'
]);

/**
 * 변환 결과에 등장한 블록 타입을 모아 처음 보는 것이 있으면 알려준다.
 * Notion 신기능은 이름조차 모르는 타입으로 오기 때문에 이렇게 잡아낸다.
 */
function warnUnknownBlockTypes(mdBlocks, seen = new Set()) {
  for (const block of mdBlocks) {
    if (block.type) seen.add(block.type);
    if (block.children?.length) warnUnknownBlockTypes(block.children, seen);
  }
  return seen;
}

/**
 * Notion 페이지를 Markdown으로 변환
 */
async function convertPageToMarkdown(pageId, { mediaDir, mediaSubpath }) {
  try {
    const mdBlocks = await n2m.pageToMarkdown(pageId);

    const unknown = [...warnUnknownBlockTypes(mdBlocks)].filter((t) => !KNOWN_BLOCK_TYPES.has(t));
    if (unknown.length > 0) {
      console.warn(`   ⚠️  처음 보는 블록 타입: ${unknown.join(', ')} — 출력이 깨질 수 있습니다`);
      if (process.env.DEBUG) {
        console.warn(`      구조 확인용: ${JSON.stringify(mdBlocks).slice(0, 500)}`);
      }
    }

    const mdString = n2m.toMarkdownString(mdBlocks);

    return await postProcess(mdString.parent || '', { mediaDir, mediaSubpath });
  } catch (error) {
    console.error(`❌ 페이지 변환 실패 (${pageId}):`, error.message);
    // 빈 글을 써버리면 다음 동기화에서 '변경 없음'으로 걸러져 영영 복구되지 않는다
    return null;
  }
}

/**
 * 메인 실행 함수
 */
async function main() {
  console.log('🚀 Notion 동기화 시작...\n');

  try {
    // _posts 디렉토리 확인 및 생성
    if (!existsSync(POSTS_DIR)) {
      await mkdir(POSTS_DIR, { recursive: true });
      console.log(`📁 ${POSTS_DIR} 디렉토리 생성됨`);
    }

    // Notion 데이터베이스에서 상태가 "완료"인 페이지 조회 (페이지네이션 처리)
    console.log('📡 Notion 데이터베이스 조회 중...');
    const pages = [];
    let cursor = undefined;
    let hasMore = true;

    while (hasMore) {
      const response = await notion.databases.query({
        database_id: NOTION_DATABASE_ID,
        filter: {
          property: '상태',
          status: {
            equals: '완료'
          }
        },
        sorts: [
          {
            property: '생성 일시',
            direction: 'descending'
          }
        ],
        start_cursor: cursor,
        page_size: 100
      });

      pages.push(...response.results);
      hasMore = response.has_more;
      cursor = response.next_cursor;
    }

    console.log(`✓ ${pages.length}개의 완료된 페이지 발견\n`);

    // 상태가 "삭제"인 페이지 조회 (삭제 대상)
    console.log('🗑️  삭제 대상 페이지 조회 중...');
    const deletePages = [];
    cursor = undefined;
    hasMore = true;

    while (hasMore) {
      const response = await notion.databases.query({
        database_id: NOTION_DATABASE_ID,
        filter: {
          property: '상태',
          status: {
            equals: '삭제'
          }
        },
        sorts: [
          {
            property: '생성 일시',
            direction: 'descending'
          }
        ],
        start_cursor: cursor,
        page_size: 100
      });

      deletePages.push(...response.results);
      hasMore = response.has_more;
      cursor = response.next_cursor;
    }

    console.log(`✓ ${deletePages.length}개의 삭제 대상 페이지 발견\n`);

    let successCount = 0;
    let errorCount = 0;
    let updateCount = 0;
    let skipCount = 0;
    const updatedFiles = [];

    // 각 페이지를 처리
    if (pages.length === 0) {
      console.log('⚠️  동기화할 완료된 페이지가 없습니다.\n');
    }

    for (const page of pages) {
      try {
        const { title, dateStr } = getPostIdentity(page);
        
        if (!title || title === 'Untitled') {
          console.warn(`⚠️  제목이 없는 페이지 건너뜀: ${page.id}`);
          continue;
        }

        if (!dateStr) {
          console.warn(`⚠️  생성 일시가 없는 페이지 건너뜀: ${title}`);
          continue;
        }

        // 파일명 생성
        const slug = createSlug(title);
        const datePrefix = getDatePrefix(dateStr);
        const filename = `${datePrefix}-${slug}.md`;
        const filepath = join(POSTS_DIR, filename);

        // 파일이 존재하는지 확인하고 last_edited_time 비교
        const fileExists = existsSync(filepath);
        let shouldUpdate = true;

        if (fileExists) {
          try {
            // Git의 마지막 커밋 시간 사용 (GitHub에 올라간 실제 수정 시간)
            const gitCommitTime = getGitLastCommitTime(filepath);
            // Notion API가 자동으로 제공하는 페이지 마지막 수정 시간
            const notionLastEdited = new Date(page.last_edited_time).getTime();
            
            // Git에 커밋 기록이 없으면 업데이트 진행
            if (gitCommitTime === null) {
              if (process.env.DEBUG) {
                console.log(`  📅 ${filename}: Git 커밋 기록 없음, 업데이트 진행`);
              }
            } else {
              // 디버깅: 시간 비교 정보 출력 (환경 변수로 제어 가능)
              if (process.env.DEBUG) {
                console.log(`  📅 ${filename}:`);
                console.log(`     Notion 수정: ${new Date(notionLastEdited).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}`);
                console.log(`     Git 커밋: ${new Date(gitCommitTime).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}`);
              }
              
              // Notion에서 수정된 시간이 Git 커밋 시간보다 이전이거나 같으면 스킵
              if (notionLastEdited <= gitCommitTime) {
                shouldUpdate = false;
                skipCount++;
                if (process.env.DEBUG) {
                  console.log(`     → 변경 없음, 스킵`);
                }
              } else {
                if (process.env.DEBUG) {
                  console.log(`     → 변경 감지, 업데이트 필요`);
                }
              }
            }
          } catch (error) {
            // 에러 발생 시 업데이트 진행
            console.warn(`⚠️  파일 정보 확인 실패 (${filename}), 업데이트 진행:`, error.message);
          }
        }

        if (!shouldUpdate) {
          continue;
        }

        // 미디어 저장 위치 결정
        const declaredSubpath = getPropertyValue(page, '미디어 경로', 'rich_text');
        const mediaSubpath = resolveMediaSubpath(declaredSubpath, slug);
        const mediaDir = join(REPO_ROOT, mediaSubpath.replace(/^\//, ''));

        // 본문 변환 (+ 미디어 내려받기, 토글·콜아웃 보정)
        const converted = await convertPageToMarkdown(page.id, { mediaDir, mediaSubpath });

        if (!converted) {
          console.error(`❌ 변환 실패로 건너뜀: ${filename}`);
          errorCount++;
          continue;
        }

        const { markdown: content, downloaded, skipped, failed, features, thumbnail } = converted;

        // 받지 못한 미디어가 있으면 1시간 뒤 만료되는 Notion 주소가 본문에 남는다.
        // 이대로 커밋하면 다음 동기화가 '변경 없음'으로 건너뛰어 복구되지 않으므로
        // 이번에는 쓰지 않고 다음 동기화에서 다시 시도한다(기존 파일은 그대로 둔다).
        if (failed > 0) {
          console.error(`❌ 미디어 ${failed}개를 받지 못해 건너뜀, 다음 동기화에서 재시도: ${filename}`);
          errorCount++;
          continue;
        }

        if (downloaded + skipped > 0) {
          console.log(`   📎 미디어 ${downloaded}개 저장 (재사용 ${skipped}개)`);
        }

        // 미디어가 있을 때만 media_subpath 를 남긴다
        if (thumbnail) {
          console.log(`   🖼️  썸네일: ${thumbnail.path}`);
        }

        const hasDeclaredSubpath = Boolean(declaredSubpath && declaredSubpath.trim());
        const { frontMatter } = generateFrontMatter(page, {
          mediaSubpath: downloaded + skipped > 0 || hasDeclaredSubpath ? mediaSubpath : null,
          features,
          thumbnail
        });

        // 파일 작성
        const fullContent = frontMatter + '\n' + content;
        await writeFile(filepath, fullContent, 'utf-8');

        const action = fileExists ? '업데이트' : '생성';
        console.log(`✓ ${filename} (${action})`);
        updatedFiles.push(filename);
        successCount++;
        if (fileExists) updateCount++;
      } catch (error) {
        console.error(`❌ 페이지 처리 실패 (${page.id}):`, error.message);
        errorCount++;
      }
    }

    // 상태가 "삭제"인 페이지의 파일 삭제
    let deletedCount = 0;
    const deletedFiles = [];
    const removedSubpaths = [];
    
    if (deletePages.length > 0) {
      console.log('\n🗑️  삭제 대상 파일 처리 중...');
      
      for (const page of deletePages) {
        try {
          const { title, dateStr } = getPostIdentity(page);
          
          if (!title || title === 'Untitled') {
            console.warn(`⚠️  제목이 없는 삭제 대상 페이지 건너뜀: ${page.id}`);
            continue;
          }

          if (!dateStr) {
            console.warn(`⚠️  생성 일시가 없는 삭제 대상 페이지 건너뜀: ${title}`);
            continue;
          }

          // 파일명 생성
          const slug = createSlug(title);
          const datePrefix = getDatePrefix(dateStr);
          const filename = `${datePrefix}-${slug}.md`;
          const filepath = join(POSTS_DIR, filename);

          // 파일이 존재하면 삭제
          if (existsSync(filepath)) {
            // 지우기 전에 어떤 미디어 폴더를 쓰던 글인지 기억해둔다
            const removed = await readFile(filepath, 'utf-8');
            const usedSubpath = removed.match(/^media_subpath:\s*(.+)$/m);
            if (usedSubpath) {
              removedSubpaths.push(usedSubpath[1].trim().replace(/\/+$/, ''));
            }

            await unlink(filepath);
            console.log(`🗑️  ${filename} (삭제)`);
            deletedFiles.push(filename);
            deletedCount++;
          } else {
            console.log(`⚠️  ${filename} (파일 없음, 스킵)`);
          }
        } catch (error) {
          console.error(`❌ 삭제 대상 페이지 처리 실패 (${page.id}):`, error.message);
        }
      }
    }

    await reportOrphanMedia(removedSubpaths);

    console.log(`\n✅ 동기화 완료:`);
    console.log(`   - 생성/업데이트: ${successCount}개 (신규: ${successCount - updateCount}개, 업데이트: ${updateCount}개)`);
    console.log(`   - 변경 없음: ${skipCount}개`);
    console.log(`   - 삭제: ${deletedCount}개`);
    console.log(`   - 실패: ${errorCount}개`);
    
    // 업데이트/삭제된 파일 목록을 환경 변수로 내보내기 (GitHub Actions에서 사용)
    const allChangedFiles = [...updatedFiles, ...deletedFiles];
    if (allChangedFiles.length > 0) {
      process.env.UPDATED_FILES = JSON.stringify(allChangedFiles);
      if (updatedFiles.length > 0) {
        console.log(`\n📝 업데이트된 파일: ${updatedFiles.join(', ')}`);
      }
      if (deletedFiles.length > 0) {
        console.log(`🗑️  삭제된 파일: ${deletedFiles.join(', ')}`);
      }
    }
  } catch (error) {
    console.error('❌ 동기화 중 오류 발생:', error);
    process.exit(1);
  }
}

// 스크립트 실행
main().catch(error => {
  console.error('❌ 치명적 오류:', error);
  process.exit(1);
});

