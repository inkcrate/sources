/*
 * Aqua Manga — JavaScript source.
 *
 * WP-Manga underneath, so the addresses are Madara's, but the theme is the
 * site's own: browse and the title page share no markup with Madara, while
 * search and the reader still do. That split is why it isn't a madara.js row.
 *  - **A title page's chapter list sits next to "similar" cards and two quick
 *    buttons** pointing at the same chapters, so only `.aqua-ch-item` counts.
 *  - **Image addresses start with a space**, so they're trimmed before use.
 *  - **Chapter dates are only ever "2 months ago"**, so they are approximate.
 */

var SELECTORS = {
  browseCard: '.aqua-manga-card',
  browseTitle: '.aqua-manga-card__title a',
  searchRow: '.c-tabs-item__content',
  searchTitle: '.post-title a',
  image: 'img',
  heading: '.aqua-sp-title',
  cover: '.aqua-sp-cover img',
  description: '#aqua-synopsis',
  genre: '.aqua-series-genre-pill',
  fact: '.aqua-sp-fact',
  chapter: 'a.aqua-ch-item',
  chapterName: '.aqua-ch-item__name',
  chapterDate: '.aqua-ch-item__time',
  page: 'img.wp-manga-chapter-img'
};

var UNITS = {
  minute: 60e3, min: 60e3, hour: 3600e3, day: 86400e3,
  week: 604800e3, month: 2592000e3, year: 31536000e3
};

function trimmed(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function pageNumber(page) {
  var n = parseInt(page, 10);
  return (isNaN(n) || n < 1) ? 1 : n;
}

function seriesPath(href) {
  return host.regex.first('(/manga/[^/?#"]+/)', '', String(href || '') + '/') || '';
}

function parseListing(html, rowSelector, titleSelector) {
  var rows = host.html.parse(html).select(rowSelector);
  var out = [];
  var seen = {};
  for (var i = 0; i < rows.length; i++) {
    var link = rows[i].selectFirst(titleSelector);
    if (!link) continue;
    var path = seriesPath(link.attr('href'));
    var title = trimmed(link.text());
    if (!path || !title || seen[path]) continue;
    seen[path] = true;
    var image = rows[i].selectFirst(SELECTORS.image);
    out.push({
      url: path,
      title: title,
      thumbnailUrl: image ? trimmed(image.attr('src')) : '',
      status: 'Unknown'
    });
  }
  return out;
}

function statusOf(value) {
  var text = String(value || '').toLowerCase();
  if (text.indexOf('ongoing') >= 0) return 'Ongoing';
  if (text.indexOf('complete') >= 0) return 'Completed';
  if (text.indexOf('hiatus') >= 0 || text.indexOf('hold') >= 0) return 'On Hiatus';
  if (text.indexOf('cancel') >= 0) return 'Cancelled';
  return 'Unknown';
}

function dateFrom(value) {
  var parts = /^(\d+) ([a-z]+?)s? ago$/i.exec(trimmed(value));
  var unit = parts ? UNITS[parts[2].toLowerCase()] : 0;
  return unit ? Date.now() - parseInt(parts[1], 10) * unit : null;
}

function browse(order, page) {
  var n = pageNumber(page);
  return parseListing(
    host.http.get(host.baseUrl + '/manga/' + (n > 1 ? 'page/' + n + '/' : '') + '?m_orderby=' + order),
    SELECTORS.browseCard, SELECTORS.browseTitle
  );
}

var SourceBundle = {
  fetchPopular: function (page) { return browse('views', page); },

  fetchLatest: function (page) { return browse('latest', page); },

  fetchSearch: function (text, page) {
    var n = pageNumber(page);
    return parseListing(
      host.http.get(
        host.baseUrl + '/' + (n > 1 ? 'page/' + n + '/' : '') +
        '?s=' + encodeURIComponent(text) + '&post_type=wp-manga'
      ),
      SELECTORS.searchRow, SELECTORS.searchTitle
    );
  },

  getMangaDetails: function (url) {
    var path = seriesPath(url);
    var doc = host.html.parse(host.http.get(host.baseUrl + path));
    var details = { url: path, status: 'Unknown', genres: [] };

    var heading = doc.selectFirst(SELECTORS.heading);
    if (heading) details.title = trimmed(heading.text());
    var cover = doc.selectFirst(SELECTORS.cover);
    if (cover) details.thumbnailUrl = trimmed(cover.attr('src'));

    var summary = doc.selectFirst(SELECTORS.description);
    if (summary) {
      var lines = summary.select('p');
      var words = [];
      for (var p = 0; p < lines.length; p++) {
        var line = trimmed(lines[p].text());
        if (line) words.push(line);
      }
      details.description = words.join('\n\n') || trimmed(summary.text());
    }

    var genres = doc.select(SELECTORS.genre);
    for (var g = 0; g < genres.length; g++) {
      var genre = trimmed(genres[g].text());
      if (genre) details.genres.push(genre);
    }

    var facts = doc.select(SELECTORS.fact);
    for (var i = 0; i < facts.length; i++) {
      var name = facts[i].selectFirst('dt');
      var value = facts[i].selectFirst('dd');
      if (!name || !value) continue;
      var label = trimmed(name.text()).toLowerCase();
      if (label === 'status') {
        details.status = statusOf(value.text());
      } else if (label === 'author' || label === 'artist') {
        var links = value.select('a');
        var people = [];
        for (var j = 0; j < links.length; j++) people.push(trimmed(links[j].text()));
        details[label] = people.join(', ');
      }
    }
    return details;
  },

  getChapterList: function (url) {
    var path = seriesPath(url);
    var rows = host.html.parse(host.http.get(host.baseUrl + path)).select(SELECTORS.chapter);
    var out = [];
    var seen = {};
    for (var i = 0; i < rows.length; i++) {
      var href = host.regex.first('(/manga/[^?#"]+)', '', rows[i].attr('href') || '');
      if (!href || href.indexOf(path) !== 0 || seen[href]) continue;
      seen[href] = true;
      var label = rows[i].selectFirst(SELECTORS.chapterName);
      var name = trimmed(label ? label.text() : '') || 'Chapter';
      var date = rows[i].selectFirst(SELECTORS.chapterDate);
      out.push({
        url: href,
        name: name,
        chapterNumber: parseFloat(
          host.regex.first('[Cc]hapter\\s*([0-9]+(?:\\.[0-9]+)?)', '', name) ||
          host.regex.first('([0-9]+(?:\\.[0-9]+)?)', '', name)
        ),
        dateUpload: date ? dateFrom(date.text()) : null
      });
    }
    return out;
  },

  getPageList: function (chapterUrl) {
    var images = host.html.parse(host.http.get(host.baseUrl + chapterUrl)).select(SELECTORS.page);
    var out = [];
    for (var i = 0; i < images.length; i++) {
      var src = trimmed(images[i].attr('src'));
      if (src) out.push({ url: src });
    }
    return out;
  }
};
