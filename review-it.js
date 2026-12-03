/**
 * @Project: Review-It Universal Collector Engine
 * @Version: v1.1.0 (Strict Board #4 Isolation Patch)
 * @Update:
 *  1. [차단] 타 게시판(101 상품속성/스타일, 1002 커스텀, 6 Q&A 등) 유입 100% 원천 차단
 *  2. [도메인] 독립 도메인 환경 카페24 Mall ID 역추적 보강
 *  3. [데이터] product_no, product_name, product_image 추출 및 자가 치유 유지
 */

(function (window) {
  const cleanEditorText = (text) => {
    if (!text) return "";
    return text
      .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
      .replace(/p\.p1\s*\{[^}]*\}/gi, '')
      .replace(/span\.s1\s*\{[^}]*\}/gi, '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  };

  const getDynamicConfig = () => {
    let cafe24MallId = null;

    if (typeof window.CAFE24API !== 'undefined' && window.CAFE24API.MALL_ID) {
      cafe24MallId = window.CAFE24API.MALL_ID;
    } else if (typeof window.SHOP_ID !== 'undefined' && window.SHOP_ID) {
      cafe24MallId = window.SHOP_ID;
    } else if (typeof EC_SHOP_ID !== 'undefined' && EC_SHOP_ID) {
      cafe24MallId = EC_SHOP_ID;
    }

    if (!cafe24MallId) {
      const scripts = document.querySelectorAll('script[src*="cafe24"], link[href*="cafe24"]');
      for (const el of scripts) {
        const url = el.src || el.href || '';
        const match = url.match(/\/\/([a-z0-9_-]+)\.cafe24(?:api)?\.com/i);
        if (match && match[1] && !['img', 'echosting', 'www', 'm', 'js'].includes(match[1].toLowerCase())) {
          cafe24MallId = match[1];
          break;
        }
      }
    }

    let host = window.location.hostname;
    let fallbackMallId = host.split('.').filter(part => !['www', 'm', 'cafe24', 'com', 'co', 'kr'].includes(part))[0];

    const finalMallId = cafe24MallId || fallbackMallId || 'default_mall';

    return {
      sbUrl: 'https://ozxnynnntkjjjhyszbms.supabase.co/rest/v1',
      sbKey: 'sb_publishable_ppOXwf1JcyyAalzT7tgzdw_OZYfCFVt',
      mallId: finalMallId,
      targetBoardNo: '4',
      defaultImg: 'https://review-it-tau.vercel.app/assets/rit_noimg.jpg'
    };
  };

  async function sync() {
    const CONFIG = getDynamicConfig();
    console.log("▶ [REVIEW-IT Collector] 인식된 Mall ID:", CONFIG.mallId);

    const lastSync = localStorage.getItem('rit_last_sync');
    const now = new Date().getTime();
    const COOLDOWN_MS = 1000 * 60 * 60; // 1시간 쿨타임

    if (lastSync && (now - parseInt(lastSync) < COOLDOWN_MS)) {
      console.log(`⏳ [REVIEW-IT Collector] 동기화 쿨타임 대기 중입니다.`);
      return;
    }

    const payload = [];
    let items;
    let doc;

    try {
      const boardUrl = `/board/product/list.html?board_no=${CONFIG.targetBoardNo}`;
      const response = await fetch(boardUrl);
      const htmlText = await response.text();

      const parser = new DOMParser();
      doc = parser.parseFromString(htmlText, 'text/html');

      items = doc.querySelectorAll(`
          .xans-board-listpackage-4 .xans-record-,
          .xans-board-4 .xans-record-,
          .xans-board-listpackage .xans-record-, 
          .xans-product-review .xans-record-,
          tr[id^="record"], 
          .boardList tr, 
          .border-b.group,
          li.review_list_item
      `);

      console.log(`✅ [REVIEW-IT Collector] 백그라운드 게시판 로드 성공! (${items.length}개 후보 요소 탐색)`);
    } catch (error) {
      console.error("❌ [REVIEW-IT Collector] 백그라운드 게시판 로드 실패:", error);
      return;
    }

    items.forEach(el => {
      // 🛡️ [1차 방어] 상위 DOM 트리에 타 게시판 모듈 클래스(예: xans-board-101, 1002, 6 등)가 있으면 즉시 차단
      let parentCursor = el;
      let isOtherBoardModule = false;
      while (parentCursor && parentCursor !== doc.body) {
        const cls = parentCursor.className || '';
        if (typeof cls === 'string' && cls.includes('xans-board-')) {
          const matches = [...cls.matchAll(/xans-board-(?:listpackage-|list-|product-)?(\d+)\b/g)].map(m => m[1]);
          if (matches.length > 0 && !matches.includes(CONFIG.targetBoardNo)) {
            isOtherBoardModule = true;
            break;
          }
        }
        parentCursor = parentCursor.parentElement;
      }
      if (isOtherBoardModule) return;

      // 게시글 상세 링크 탐색
      const link = el.querySelector('a[href*="article_no="], a[href*="/article/"], a[href*="no="]');
      if (!link) return;

      const rawHref = link.getAttribute('href');
      if (!rawHref || rawHref.startsWith('javascript:')) return;

      let parsedUrl;
      try {
        parsedUrl = new URL(rawHref, window.location.origin);
      } catch (e) {
        return;
      }

      // 🛡️ [2차 핵심 방어] 링크 내 board_no와 article_no 정밀 검증
      const decodedPathname = decodeURIComponent(parsedUrl.pathname);
      let detectedBoardNo = parsedUrl.searchParams.get('board_no');
      let articleNo = parsedUrl.searchParams.get('article_no') || parsedUrl.searchParams.get('no');

      // 카페24 SEO URL 규격(/article/게시판슬러그/{board_no}/{article_no}/) 판별
      const seoMatch = decodedPathname.match(/\/article\/[^/]+\/(\d+)\/(\d+)(?:\/|$)/i);
      if (seoMatch) {
        detectedBoardNo = seoMatch[1];
        articleNo = seoMatch[2];
      }

      // 게시판 번호가 정확히 '4'가 아니거나(101, 1002 등 차단), 글 번호가 없으면 수집 제외
      if (detectedBoardNo !== CONFIG.targetBoardNo || !articleNo) {
        return;
      }

      // 리뷰 제목 추출
      let subjectEl = el.querySelector('.subject, .title, .board_title, .td_subject');
      let targetText = link ? link.innerText : (subjectEl ? subjectEl.innerText : "");
      let cleanSubject = "포토 리뷰입니다.";

      if (targetText) {
        let temp = targetText.split('\n')[0].replace(/^제목\s*:?\s*/i, '').trim();
        temp = temp.replace(/\s+/g, ' ').trim();

        if (temp.length > 0) {
          cleanSubject = cleanEditorText(temp);
          if (cleanSubject.length > 25) {
            cleanSubject = cleanSubject.substring(0, 25) + '...';
          }
        }
      }

      // 1. 상품 번호(product_no) 추출
      let extractedProductNo = null;
      const productLink = el.querySelector('a[href*="product_no="]');
      if (productLink) {
        const pMatch = productLink.getAttribute('href').match(/product_no=(\d+)/);
        if (pMatch) extractedProductNo = pMatch[1];
      }

      // 2. 상품명(product_name) 추출 및 방어 로직
      let extractedProductName = null;
      const pNameEl = el.querySelector('.typeProduct a, td.product a, .product-name, .prd-name, .product_name');

      if (pNameEl) {
        let tempName = pNameEl.innerText.replace(/\n/g, '').trim();
        if (tempName !== cleanSubject && !tempName.includes(cleanSubject.replace('...', ''))) {
          extractedProductName = tempName;
        }
      }

      let authorNameEl = el.querySelector('.writer, .name, td.name, span.name, .td_name, td.writer');
      let cleanWriter = null;
      if (authorNameEl) {
        let clone = authorNameEl.cloneNode(true);
        clone.querySelectorAll('.displaynone').forEach(h => h.remove());

        let tempName = clone.innerText.replace(/\(ip:.*\)/gi, '').trim();

        // ✅ 텍스트가 없을 때 관리자 아이콘 이미지 감지
        if (!tempName) {
          const adminImg = clone.querySelector('img');
          if (adminImg) {
            const alt = (adminImg.getAttribute('alt') || '').trim();
            const src = (adminImg.getAttribute('src') || '').toLowerCase();
            if (alt && !/등급|레벨|icon/i.test(alt)) {
              tempName = alt;
            } else if (/admin|staff|master|manager|ico_admin|operator/i.test(src)) {
              tempName = '관리자';
            }
          }
        }

        if (tempName) cleanWriter = tempName;
      }


      let thumbUrl = CONFIG.defaultImg;
      let reviewImg = el.querySelector('img[src*="/board/"]:not([src*="icon"])');
      let productImg = el.querySelector('.typeProduct img, td.thumb img, .product-img img, img[src*="/product/"]:not([src*="icon"])');

      if (!reviewImg && !productImg) {
        productImg = el.querySelector('.typeProduct img, .xans-board-product img, .xans-board-product-4 img');
      }

      // 3. 상품 이미지(product_image) 추출
      let extractedProductImg = null;
      if (productImg && productImg.getAttribute('src')) {
        let src = productImg.getAttribute('src');
        if (!src.match(/star|icon|btn|logo|dummy|ec2-common|echosting/i)) {
          extractedProductImg = src.startsWith('//') ? 'https:' + src : (src.startsWith('/') ? window.location.origin + src : src);
        }
      }

      if (reviewImg && reviewImg.getAttribute('src')) {
        thumbUrl = reviewImg.getAttribute('src');
      } else if (productImg && productImg.getAttribute('src')) {
        thumbUrl = productImg.getAttribute('src');
      }

      if (!thumbUrl || thumbUrl.match(/star|icon|btn|logo|dummy|ec2-common|echosting|thumb\/75x75|rating|댓글/i)) {
        thumbUrl = extractedProductImg ? extractedProductImg : CONFIG.defaultImg;
      }

      if (thumbUrl.startsWith('//')) {
        thumbUrl = 'https:' + thumbUrl;
      } else if (thumbUrl.startsWith('/')) {
        thumbUrl = window.location.origin + thumbUrl;
      }

      let extractedStar = 5;
      const starImg = el.querySelector('img[src*="icon-star-rating"]');
      if (starImg) {
        const match = starImg.getAttribute('src').match(/icon-star-rating(\d+)/);
        if (match && match[1]) extractedStar = parseInt(match[1], 10);
      }

      const reviewData = {
        mall_id: CONFIG.mallId,
        article_no: String(articleNo),
        board_no: CONFIG.targetBoardNo,
        subject: cleanSubject,
        content: "본문을 불러오는 중입니다...",
        stars: extractedStar,
        image_urls: thumbUrl ? [thumbUrl] : []
      };

      // ✅ 작성자가 정상 추출된 경우에만 DB 반영
      if (cleanWriter) {
        reviewData.writer = cleanWriter;
        reviewData.author_name = cleanWriter;
      }


      if (extractedProductNo) reviewData.product_no = extractedProductNo;
      if (extractedProductName) reviewData.product_name = extractedProductName;
      if (extractedProductImg) reviewData.product_image = extractedProductImg;

      payload.push(reviewData);
    });

    if (payload.length === 0) {
      localStorage.setItem('rit_last_sync', new Date().getTime().toString());
      return;
    }

    const uniqueMap = new Map();
    payload.forEach(item => {
      if (!uniqueMap.has(item.article_no)) uniqueMap.set(item.article_no, item);
    });
    const limitedPayload = Array.from(uniqueMap.values()).slice(0, 20);

    if (limitedPayload.length === 0) return;

    try {
      const allKeys = [...new Set(limitedPayload.flatMap(Object.keys))];
      const normalizedPayload = limitedPayload.map(review => {
        const normalized = {};
        allKeys.forEach(key => {
          normalized[key] = review[key] !== undefined ? review[key] : null;
        });
        return normalized;
      });

      const res = await fetch(`${CONFIG.sbUrl}/reviews?on_conflict=mall_id,article_no`, {
        method: 'POST',
        headers: {
          'apikey': CONFIG.sbKey,
          'Authorization': `Bearer ${CONFIG.sbKey}`,
          'Content-Type': 'application/json',
          'Prefer': 'resolution=merge-duplicates'
        },
        body: JSON.stringify(normalizedPayload)
      });

      if (res.ok) {
        console.log(`✅ [REVIEW-IT Collector] 동기화 완료 (${limitedPayload.length}건)`);
        localStorage.setItem('rit_last_sync', new Date().getTime().toString());
      } else {
        console.error("❌ 데이터 전송 실패:", await res.text());
      }
    } catch (e) {
      console.error(e);
    }
  }

  setTimeout(sync, 2000);
})(window);
