// XHZone 站源模块 · 1.0.1（全部分页修复）
const siteBaseUrl = "https://xhzone.life";
const userAgent =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36";
const requestTimeoutMs = 20 * 1000;
const responseLimit = 12 * 1024 * 1024;
const channelName = "XHZone";

function text(value) {
  if (value === null || value === undefined) {
    return "";
  }
  return String(value).trim();
}

function htmlUnescape(value) {
  return String(value)
    .replace(/&#x([0-9a-f]+);/gi, function (entity, code) {
      const number = parseInt(code, 16);
      return number > 0 && number <= 0x10ffff ? String.fromCodePoint(number) : entity;
    })
    .replace(/&#(\d+);/g, function (entity, code) {
      const number = parseInt(code, 10);
      return number > 0 && number <= 0x10ffff ? String.fromCodePoint(number) : entity;
    })
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'");
}

function stripTags(value) {
  return htmlUnescape(String(value === null || value === undefined ? "" : value).replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function abs(value) {
  const raw = text(value).replace(/&amp;/gi, "&");
  if (!raw) return "";
  if (raw.indexOf("//") === 0) return "https:" + raw;
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.charAt(0) === "/") return siteBaseUrl + raw;
  return siteBaseUrl + "/" + raw;
}

function fetchPage(path) {
  const url = siteBaseUrl + path;
  const response = host.fetch({
    url: url,
    method: "GET",
    headers: {
      "User-Agent": userAgent,
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9,zh-CN;q=0.8",
      "Cache-Control": "no-cache",
      Referer: siteBaseUrl + "/",
    },
    timeoutMs: requestTimeoutMs,
    followRedirects: true,
    anyStatus: true,
    limit: responseLimit,
  });
  if (!response || response.status !== 200) {
    const status = response ? response.status : "无响应";
    throw new Error("XHZone 页面请求失败（HTTP " + status + "）");
  }
  const body = text(response.body);
  if (!body) {
    throw new Error("XHZone 页面内容为空");
  }
  return body;
}

function extractJsonArray(body, key) {
  const s = String(body || "");
  const keyIndex = s.indexOf('"' + key + '"');
  if (keyIndex < 0) return null;
  const start = s.indexOf("[", keyIndex + key.length + 2);
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < s.length; i++) {
    const ch = s.charAt(i);
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === "[") {
      depth++;
    } else if (ch === "]") {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(s.slice(start, i + 1));
        } catch (error) {
          return null;
        }
      }
    }
  }
  return null;
}

function sourceIdFromUrl(value) {
  let raw = text(value).replace(/&amp;/gi, "&");
  if (/^https?:\/\//i.test(raw)) {
    raw = raw.replace(/^https?:\/\/[^/]+/i, "");
  }
  raw = raw.replace(/^\/+|\/+$/g, "");
  if (raw.indexOf("videos/") !== 0) {
    const at = raw.indexOf("videos/");
    if (at >= 0) raw = raw.slice(at);
  }
  return raw;
}

function durationText(value) {
  const seconds = Math.max(0, Math.floor(Number(value) || 0));
  if (seconds === 0) return "";
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return minutes + ":" + (rest < 10 ? "0" : "") + rest;
}

function parseVideos(html) {
  const out = [];
  const seen = {};
  const rows = extractJsonArray(html, "videoThumbProps");
  if (Array.isArray(rows)) {
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (!row || typeof row !== "object") continue;
      const sourceId = sourceIdFromUrl(row.pageURL || row.pageUrl || row.url || "");
      const title = stripTags(row.title || "");
      if (sourceId.indexOf("videos/") !== 0 || !title) continue;
      if (seen[sourceId]) continue;
      const cover = abs(row.thumbURL || row.imageURL || row.previewThumbURL || "");
      seen[sourceId] = true;
      out.push({
        id: host.dramaId(sourceId),
        source: host.source,
        sourceId: sourceId,
        title: title,
        name: title,
        cover: cover,
        coverUrl: cover,
        channelName: channelName,
        remark: durationText(row.duration),
        totalEpisode: 0,
        episodeCount: 0,
      });
    }
  }
  return out;
}

function maxPage(html) {
  const s = String(html || "");
  // 分类页/首页：paginationProps.lastPageNumber
  let m = s.match(/"paginationProps"\s*:\s*\{[\s\S]{0,400}?"lastPageNumber"\s*:\s*(\d+)/i);
  if (m) return Math.max(1, parseInt(m[1], 10));
  // 搜索页：pagination.maxPages
  m = s.match(/"pagination"\s*:\s*\{[\s\S]{0,400}?"maxPages"\s*:\s*(\d+)/i);
  if (m) return Math.max(1, parseInt(m[1], 10));
  // 兜底一：任意 lastPageNumber / maxPages
  m = s.match(/"lastPageNumber"\s*:\s*(\d+)/i) || s.match(/"maxPages"\s*:\s*(\d+)/i);
  if (m) return Math.max(1, parseInt(m[1], 10));
  // 兜底二：页码链接
  let max = 1;
  const re = /(?:page(?:&#x3D;|=)|[?&]page=)(\d+)/gi;
  let match;
  while ((match = re.exec(s)) !== null) {
    const value = parseInt(match[1], 10);
    if (value > max) max = value;
  }
  return max;
}

function catalogAddress(page, slug) {
  const hasCategory = slug && slug !== "home" && slug !== "all";
  if (hasCategory) {
    // 分类页：/categories/<slug>、/categories/<slug>/2 ...
    return page > 1 ? "/categories/" + slug + "/" + page : "/categories/" + slug;
  }
  // 首页：/、/2、/3 ...
  return page > 1 ? "/" + page : "/";
}

function parseCategories(html) {
  const items = [];
  const seen = {};
  const re = /href=["'](?:https?:\/\/xhzone\.life)?\/categories\/([a-z0-9-]+)["'][^>]*>([\s\S]{0,180}?)<\/a>/gi;
  let match;
  while ((match = re.exec(String(html || ""))) !== null) {
    const slug = match[1].toLowerCase();
    const name = stripTags(match[2]);
    if (!slug || !name || seen[slug]) continue;
    seen[slug] = true;
    items.push({ id: slug, name: name });
  }
  return items;
}

function categories(force) {
  if (!force) {
    try {
      const cached = JSON.parse(host.cacheGet("categories") || "null");
      if (Array.isArray(cached) && cached.length > 0) return cached;
    } catch (error) {}
  }
  const html = fetchPage("/");
  const items = parseCategories(html);
  if (items.length === 0) {
    throw new Error("XHZone 未返回分类");
  }
  try {
    host.cacheSet("categories", JSON.stringify(items), 6 * 60 * 60 * 1000);
  } catch (error) {}
  return items;
}

function catalogPage(page, category) {
  page = Math.max(1, Math.floor(Number(page) || 1));
  const slug = text(category);
  if (slug && slug !== "home" && slug !== "all" && !/^[a-z0-9-]+$/.test(slug)) {
    throw new Error("XHZone 分类无效");
  }
  const html = fetchPage(catalogAddress(page, slug));
  const items = parseVideos(html);
  const pages = maxPage(html);
  return { items: items, hasMore: page < pages, page: page, totalPage: pages };
}

function search(page, query) {
  page = Math.max(1, Math.floor(Number(page) || 1));
  const keyword = text(query);
  if (!keyword) {
    return { items: [], hasMore: false, page: 1 };
  }
  if (keyword.length > 80) {
    throw new Error("请输入 1 至 80 个字符的搜索词");
  }
  let path = "/search/" + encodeURIComponent(keyword).replace(/%20/g, "+");
  if (page > 1) {
    path += "?page=" + page;
  }
  const html = fetchPage(path);
  const items = parseVideos(html);
  const pages = maxPage(html);
  return { items: items, hasMore: page < pages, page: page, totalPage: pages };
}

function detail(sourceId) {
  const path = sourceIdFromUrl(sourceId);
  if (path.indexOf("videos/") !== 0) {
    throw new Error("XHZone 影片 ID 无效");
  }
  const html = fetchPage("/" + path);
  let title = "";
  let titleMatch = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']*)["']/i);
  if (!titleMatch) titleMatch = html.match(/<h1[^>]*>([\s\S]{1,500}?)<\/h1>/i);
  if (titleMatch) title = stripTags(titleMatch[1]);
  if (!title) title = path.split("/").pop();

  let cover = "";
  const coverMatch = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']*)["']/i);
  if (coverMatch) cover = abs(coverMatch[1]);

  let desc = "";
  const descMatch = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i);
  if (descMatch) desc = stripTags(descMatch[1]);

  const chapters = [
    {
      id: host.chapterId(path, "1"),
      source: host.source,
      title: "正片",
      name: "正片",
      videoUrl: path,
      currentEpisode: 1,
      pageUrl: siteBaseUrl + "/" + path,
      referer: siteBaseUrl + "/" + path,
    },
  ];
  const drama = {
    id: host.dramaId(path),
    source: host.source,
    sourceId: path,
    title: title,
    name: title,
    cover: cover,
    coverUrl: cover,
    desc: desc,
    intro: desc,
    channelName: channelName,
    totalEpisode: 1,
    episodeCount: 1,
  };
  return { drama: drama, chapters: chapters };
}

function resolveMedia(task) {
  const chapter = task && task.chapter ? task.chapter : {};
  const drama = task && task.drama ? task.drama : {};
  let path = sourceIdFromUrl(chapter.videoUrl || drama.sourceId || "");
  if (path.indexOf("videos/") !== 0) {
    throw new Error("XHZone 播放信息无效，请返回详情页重试");
  }
  const pageUrl = siteBaseUrl + "/" + path;
  const html = fetchPage("/" + path);
  let address = "";
  const linkRe = /<link[^>]+href=["']([^"']+\.m3u8[^"']*)["'][^>]*>/gi;
  let match;
  while ((match = linkRe.exec(html)) !== null) {
    if (/^https?:\/\//i.test(match[1])) {
      address = match[1].replace(/&amp;/gi, "&");
      break;
    }
  }
  if (!address) {
    const plain = html.match(/https?:\/\/[^"'\s<>]+?\.m3u8[^"'\s<>]*/i);
    if (plain) address = plain[0].replace(/&amp;/gi, "&");
  }
  if (!address) {
    throw new Error("XHZone 详情页未找到播放地址");
  }
  return host.prepareWebMedia({ url: address, referer: pageUrl }, channelName);
}

module.exports = {
  validCategory: function (category) {
    const value = text(category);
    return value === "" || value === "home" || value === "all" || /^[a-z0-9-]+$/.test(value);
  },
  categories: categories,
  catalogPage: catalogPage,
  search: search,
  detail: detail,
  resolveMedia: resolveMedia,
};
