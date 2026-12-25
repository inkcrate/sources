/*
 * Liliana — engine source for sites on the "Liliana" manga theme.
 *
 * Only the address varies between sites, so another one is a manifest row.
 * Server-rendered, with three things worth knowing:
 *  - **A chapter's pages are not in the chapter page.** It holds an empty box
 *    and a `CHAPTER_ID`; `/ajax/image/list/chap/<id>` answers JSON whose
 *    `html` field carries the pictures. Two requests per chapter.
 *  - **There `src` is the picture and `data-src` the loading gif**, the wrong
 *    way round from every listing, so the link round each image is read.
 *  - **Chapter times are whole seconds** in `datetime`, not a date.
 */

var SELECTORS = {
  card: '.b-img a',
  image: 'img',
  heading: 'h1',
  description: '#syn-target',
  genre: 'article a[rel="tag"].label',
  fact: 'aside .y6x11p',
  factValue: '.dt',
  chapterRow: '#myUL li',
  chapterDate: 'time',
  page: 'a.readImg'
};

function trimmed(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function pageNumber(page) {
  var n = parseInt(page, 10);
  return (isNaN(n) || n < 1) ? 1 : n;
}

function seriesPath(href) {
  return host.regex.first('(/manga/[^/?#"]+)', '', String(href || '')) || '';
}

function coverFrom(node) {
  if (!node) return '';
  return node.absAttr('data-src') || node.absAttr('src');
}

function parseListing(html) {
  var cards = host.html.parse(html).select(SELECTORS.card);
  var out = [];
  var seen = {};
  for (var i = 0; i < cards.length; i++) {
    var image = cards[i].selectFirst(SELECTORS.image);
    var path = seriesPath(cards[i].attr('href'));
    var title = trimmed(image ? image.attr('alt') : '');
    if (!path || !title || seen[path]) continue;
    seen[path] = true;
    out.push({ url: path, title: title, thumbnailUrl: coverFrom(image), status: 'Unknown' });
  }
  return out;
}

function statusOf(value) {
  var text = String(value || '').toLowerCase();
  if (text.indexOf('going') >= 0) return 'Ongoing';
  if (text.indexOf('complete') >= 0) return 'Completed';
  if (text.indexOf('hiatus') >= 0 || text.indexOf('hold') >= 0) return 'On Hiatus';
  if (text.indexOf('cancel') >= 0) return 'Cancelled';
  return 'Unknown';
}

function browse(order, page) {
  return parseListing(host.http.get(
    host.baseUrl + '/all-manga/' + pageNumber(page) + '/?sort=' + order
  ));
}

function linkTexts(node) {
  var links = node.select('a');
  var words = [];
  for (var i = 0; i < links.length; i++) {
    var word = trimmed(links[i].text());
    if (word) words.push(word);
  }
  return words;
}

var SourceBundle = {
  fetchPopular: function (page) { return browse('views', page); },

  fetchLatest: function (page) { return browse('last_update', page); },

  fetchSearch: function (text, page) {
    return parseListing(host.http.get(
      host.baseUrl + '/search/' + pageNumber(page) + '/?keyword=' + encodeURIComponent(text)
    ));
  },

  getMangaDetails: function (url) {
    var path = seriesPath(url);
    var html = host.http.get(host.baseUrl + path);
    var doc = host.html.parse(html);
    var details = { url: path, status: 'Unknown', genres: [] };

    var heading = doc.selectFirst(SELECTORS.heading);
    if (heading) details.title = trimmed(heading.text());
    var summary = doc.selectFirst(SELECTORS.description);
    if (summary) details.description = trimmed(summary.text());
    details.thumbnailUrl = host.regex.first(
      'itemprop="image" content="([^"]+)"', '', html
    ) || '';

    var genres = doc.select(SELECTORS.genre);
    for (var g = 0; g < genres.length; g++) {
      var genre = trimmed(genres[g].text());
      if (genre) details.genres.push(genre);
    }

    var facts = doc.select(SELECTORS.fact);
    for (var i = 0; i < facts.length; i++) {
      var value = facts[i].selectFirst(SELECTORS.factValue);
      if (!value) continue;
      var label = trimmed(facts[i].text()).toLowerCase();
      if (label.indexOf('status') === 0) details.status = statusOf(value.text());
      else if (label.indexOf('author') === 0) details.author = linkTexts(value).join(', ');
      else if (label.indexOf('artist') === 0) details.artist = linkTexts(value).join(', ');
    }
    return details;
  },

  getChapterList: function (url) {
    var path = seriesPath(url);
    var rows = host.html.parse(host.http.get(host.baseUrl + path)).select(SELECTORS.chapterRow);
    var out = [];
    var seen = {};
    for (var i = 0; i < rows.length; i++) {
      var link = rows[i].selectFirst('a');
      var href = link ? host.regex.first('(/manga/[^?#"]+)', '', link.attr('href') || '') : '';
      if (!href || href.indexOf(path + '/') !== 0 || seen[href]) continue;
      seen[href] = true;
      var name = trimmed(link.text()) || 'Chapter';
      var time = rows[i].selectFirst(SELECTORS.chapterDate);
      var seconds = time ? parseInt(time.attr('datetime'), 10) : NaN;
      out.push({
        url: href,
        name: name,
        chapterNumber: parseFloat(
          host.regex.first('[Cc]hapter\\s*([0-9]+(?:\\.[0-9]+)?)', '', name) ||
          host.regex.first('([0-9]+(?:\\.[0-9]+)?)', '', name)
        ),
        dateUpload: seconds > 0 ? seconds * 1000 : null
      });
    }
    return out;
  },

  getPageList: function (chapterUrl) {
    var id = host.regex.first(
      'CHAPTER_ID\\s*=\\s*([0-9]+)', '', host.http.get(host.baseUrl + chapterUrl)
    );
    if (!id) return [];
    var answer = JSON.parse(host.http.get(host.baseUrl + '/ajax/image/list/chap/' + id));
    if (!answer || !answer.html) return [];
    var links = host.html.parse(answer.html).select(SELECTORS.page);
    var out = [];
    for (var i = 0; i < links.length; i++) {
      var src = links[i].absAttr('href');
      if (src) out.push({ url: src });
    }
    return out;
  }
};
