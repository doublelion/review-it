/**
- @Project: Review-It Universal Widget Engine v1.1.0
- @Update: 리스트 엔진 종속성 연동 + 메인페이지 노출 여부(Toggle) 제어 기능 추가 완료
- @Hotfix: Vercel API 응답 객체 분해(meta/reviews) 구조 완벽 대응 및 호환성 패치 완료
 */
(function (window) {
  console.log('%c[REVIEW-IT]%c Universal Widget Loaded', 'color:#3b82f6; font-weight:bold;', 'color:#FE535C;');

  const currentPath = window.location.pathname.toLowerCase();
  const decodedPath = decodeURIComponent(window.location.pathname).toLowerCase();
  const urlParams = new URLSearchParams(window.location.search);
  const boardNo = urlParams.get('board_no');

  const isProductDetailPage = currentPath.includes('/product/detail.html');
  const isBoardReadPage = currentPath.includes('/board/product/read.html') || urlParams.has('no') || urlParams.has('article_no');
  const isWriteOrModify = currentPath.includes('write.html') || currentPath.includes('modify.html');

  const isBlockedPage = isProductDetailPage || isBoardReadPage || isWriteOrModify;
  const isBoardPage = decodedPath.includes('/board/') || decodedPath.includes('상품-사용후기');
  const isReadOrWrite = currentPath.includes('read.html') || currentPath.includes('write.html') || currentPath.includes('modify.html') || urlParams.has('no') || urlParams.has('article_no');

  if (isBoardPage) {
    // 1. 일반 URL: /board/product/list... 이면서 board_no가 정확히 '4'일 때만
    const isStandardReviewBoard = currentPath.includes('/board/product/list') && (!boardNo || boardNo === '4');    // 2. 카페24 SEO URL: /board/상품-사용후기/4/ 또는 /board/review/4/ 형태일 때만
    const isSeoReviewBoard = /^\/board\/[^/]+\/4(\/|$)/.test(decodedPath) && (!boardNo || boardNo === '4');

    const isReviewList = isStandardReviewBoard || isSeoReviewBoard;

    if (isReviewList && !isReadOrWrite) {
      if (!document.getElementById('rit-list-script')) {
        const script = document.createElement('script');
        script.id = 'rit-list-script';
        script.src = `https://review-it-tau.vercel.app/review-list.js?v=${new Date().getTime()}`;
        script.defer = true;
        document.head.appendChild(script);
      }
    }
  }

  if (isBoardPage && isReadOrWrite) {
    const killWidget = () => {
      document.querySelectorAll('#review-it-widget, #rit-widget-container, .rit-list-container').forEach(el => {
        el.style.setProperty('display', 'none', 'important');
        el.innerHTML = '';
      });
    };

    killWidget();
    window.addEventListener('DOMContentLoaded', killWidget);
    const killerInterval = setInterval(killWidget, 200);
    setTimeout(() => clearInterval(killerInterval), 3000);
    return;
  }

  const getDynamicConfig = () => {
    let cafe24MallId = null;

    if (typeof window.CAFE24API !== 'undefined' && window.CAFE24API.MALL_ID) {
      cafe24MallId = window.CAFE24API.MALL_ID;
    } else if (typeof window.SHOP_ID !== 'undefined' && window.SHOP_ID) {
      cafe24MallId = window.SHOP_ID;
    } else if (typeof EC_SHOP_ID !== 'undefined' && EC_SHOP_ID) {
      cafe24MallId = EC_SHOP_ID;
    }

    let fallbackMallId = window.location.hostname.split('.').filter(part => !['www', 'm', 'cafe24', 'com', 'co', 'kr'].includes(part))[0];
    const finalMallId = cafe24MallId || fallbackMallId || 'default_mall';

    const getProductNo = () => {
      if (typeof window.iProductNo !== 'undefined' && window.iProductNo) return window.iProductNo;
      const urlParams = new URLSearchParams(window.location.search);
      return urlParams.get('product_no') || null;
    };

    const getMallName = () => {
      if (window.iMallName && window.iMallName !== "") return window.iMallName;
      const ogSiteName = document.querySelector('meta[property="og:site_name"]');
      if (ogSiteName && ogSiteName.content) return ogSiteName.content.trim();

      let title = document.title || "";
      if (title.includes('-')) {
        const parts = title.split('-');
        title = parts[parts.length - 1].trim();
      } else if (title.includes(':')) {
        title = title.split(':')[0].trim();
      }

      title = title.replace(/공식몰|공식홈페이지|온라인스토어/g, "").trim();
      if (title.length > 15) title = title.substring(0, 15) + '...';
      return title || "REVIEW-IT";
    };

    return {
      URL: 'https://ozxnynnntkjjjhyszbms.supabase.co',
      KEY: 'sb_publishable_ppOXwf1JcyyAalzT7tgzdw_OZYfCFVt',
      MALL_ID: finalMallId,
      PRODUCT_NO: getProductNo(),
      DEFAULT_IMG: 'https://review-it-tau.vercel.app/assets/rit_noimg.jpg',
      STAR_PATH: '//img.echosting.cafe24.com/skin/skin/board/icon-star-rating',
      SPAM_KEYWORDS: /star|icon|btn|logo|dummy|ec2-common|star_fill|star_empty|rating|clear/i,
      ADMIN_KEYWORDS: ['관리자', 'official', '운영자', 'admin', '대표', '주인장', 'md', '스토어', '스태프', 'staff', '엘보라'],
      MALL_NAME: getMallName()
    };
  };

  const CONFIG = getDynamicConfig();

  const ReviewApp = {
    data: {},
    listOrder: [],
    settings: {
      display_type: 'grid',
      is_header_enabled: true,
      is_main_exposed: true,
      tagline: 'Verified Authenticity',
      title: 'People Choice',
      description: '"당신의 선택에 확신을 더하는 기록"<br>텍스처부터 상세한 사용 후기까지, 실제 구매 고객들이 직접 경험하고 기록한 REVIEW-IT만의 생생한 리얼 피드를 확인해보세요.',
      display_limit: 15,
      grid_rows_desktop: 5,
      grid_rows_mobile: 2
    },
    // 🛡️ [신규] 카페24 비진열/삭제 상품 실시간 판별기 (세션 캐시로 중복 호출 완벽 방지)
    async checkProductAlive(productNo) {
      if (!productNo) return false;
      const cacheKey = `rit_prd_alive_${CONFIG.MALL_ID}_${productNo}`;
      const cached = sessionStorage.getItem(cacheKey);
      if (cached === '1') return true;
      if (cached === '0') return false;

      try {
        const res = await fetch(`/product/detail.html?product_no=${productNo}`, { method: 'GET' });
        if (!res.ok) {
          sessionStorage.setItem(cacheKey, '0');
          return false;
        }
        const html = await res.text();
        // 카페24 비진열/삭제/접근불가 안내 페이지 특유의 문구 및 구조 감지
        const isDead =
          html.includes('다시 한번 확인해주세요') ||
          html.includes('접근하신 주소의 페이지는') ||
          html.includes('사라졌거나 다른 페이지로 변경') ||
          html.includes('판매가 중지된 상품') ||
          html.includes('진열되지 않은 상품');

        sessionStorage.setItem(cacheKey, isDead ? '0' : '1');
        return !isDead;
      } catch (e) {
        return true;
      }
    },

    // 🛡️ [신규] 클릭 시 깨진 페이지 이동 원천 차단 핸들러
    async goProduct(event, productNo) {
      if (event) {
        event.preventDefault();
        event.stopPropagation();
      }
      if (!productNo) return;

      const alive = await this.checkProductAlive(productNo);
      if (!alive) {
        document.querySelectorAll(`[data-rit-prd-chip="${productNo}"]`).forEach(el => {
          el.style.setProperty('display', 'none', 'important');
        });
        alert('현재 판매 중지되었거나 진열되지 않은 상품입니다.');
        return;
      }
      window.location.href = `/product/detail.html?product_no=${productNo}`;
    },

    // 🛡️ [신규] 화면에 그려진 상품 칩들을 백그라운드에서 조용히 검사하여 죽은 상품 칩 즉시 제거
    pruneDeadProductChips(rootEl = document) {
      const chips = rootEl.querySelectorAll('[data-rit-prd-chip]');
      const uniqueNos = [...new Set(Array.from(chips).map(el => el.getAttribute('data-rit-prd-chip')).filter(Boolean))];

      uniqueNos.forEach(async (pNo) => {
        const alive = await this.checkProductAlive(pNo);
        if (!alive) {
          document.querySelectorAll(`[data-rit-prd-chip="${pNo}"]`).forEach(el => {
            el.style.setProperty('display', 'none', 'important');
          });
        }
      });
    },

    cleanEditorText(text) {
      if (!text) return "";
      return String(text)
        .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
        .replace(/p\.p1\s*\{[^}]*\}/gi, '')
        .replace(/span\.s1\s*\{[^}]*\}/gi, '')
        .replace(/&nbsp;/gi, ' ')
        .trim();
    },

    renderSkeleton(container) {
      const skeletonCards = Array(5).fill(0).map(() => `<div class="rit-skeleton-card"></div>`).join('');
      container.innerHTML = `
        <div class="rit-header-area" style="text-align:center; margin-bottom:30px; opacity:0.6;">
          <div class="rit-skeleton-text" style="width:120px; height:14px; margin:0 auto 10px;"></div>
          <div class="rit-skeleton-text" style="width:250px; height:32px; margin:0 auto;"></div>
          <div class="rit-line" style="width:30px; height:1px; background:#eaeaea; margin:15px auto;"></div>
          <div class="rit-skeleton-text" style="width:350px; height:40px; margin:0 auto; max-width:80%;"></div>
        </div>
        <div class="rit-main-grid-layout" style="overflow: hidden;">
          ${skeletonCards}
        </div>
      `;
    },

    autoCreateContainer() {
      if (typeof isBlockedPage !== 'undefined' && isBlockedPage) return;

      let container = document.getElementById('review-it-widget') || document.getElementById('rit-widget-container');
      if (container) return;

      const pathname = decodeURIComponent(window.location.pathname);
      const isMainPage = pathname === '/' || pathname === '/index.html';

      if (!isMainPage) return;

      container = document.createElement('div');
      container.id = 'review-it-widget';
      container.style.marginTop = '80px';
      container.style.marginBottom = '80px';

      const mainContent = document.querySelector('#contents') || document.querySelector('.xans-product-listmain') || document.querySelector('#wrap');
      const footer = document.querySelector('#footer');

      if (mainContent) {
        mainContent.appendChild(container);
      } else if (footer) {
        document.body.insertBefore(container, footer);
      } else {
        document.body.appendChild(container);
      }

      if (document.getElementById('review-it-widget')) this.renderSkeleton(container);
    },

    async init() {
      if (typeof isBlockedPage !== 'undefined' && isBlockedPage) {
        const hardcodedContainer = document.getElementById('review-it-widget') || document.getElementById('rit-widget-container');
        if (hardcodedContainer) {
          hardcodedContainer.style.setProperty('display', 'none', 'important');
          hardcodedContainer.innerHTML = '';
        }
        return;
      }

      this.autoCreateContainer();
      const container = document.getElementById('review-it-widget') || document.getElementById('rit-widget-container');
      if (!container) return;

      this.injectCSS();
      if (container.innerHTML.trim() === '') this.renderSkeleton(container);

      await this.loadWidgetSettings();

      const pathname = decodeURIComponent(window.location.pathname);
      const isMainPage = pathname === '/' || pathname === '/index.html';

      if (isMainPage && this.settings.is_main_exposed === false) {
        console.log('[REVIEW-IT] 메인페이지 노출 OFF 설정으로 인해 위젯을 숨깁니다.');
        container.style.setProperty('display', 'none', 'important');
        container.innerHTML = '';
        return;
      }

      const loadResult = await this.loadReviews();

      if (loadResult !== true) {
        container.style.setProperty('display', 'none', 'important');
        container.innerHTML = '';
        return;
      }

      this.renderWidget();
    },

    async loadWidgetSettings() {
      try {
        const res = await fetch(`${CONFIG.URL}/rest/v1/widget_settings?mall_id=eq.${CONFIG.MALL_ID}`, {
          headers: { 'apikey': CONFIG.KEY, 'Authorization': `Bearer ${CONFIG.KEY}` }
        });
        const data = await res.json();
        if (data && data.length > 0) {
          const s = data[0];
          Object.keys(this.settings).forEach(key => {
            if (s[key] !== undefined && s[key] !== null) {
              if (key === 'is_header_enabled' || key === 'is_main_exposed') {
                this.settings[key] = s[key];
              } else {
                let dbValue = String(s[key]).trim();
                if (dbValue === "" || dbValue === "EMPTY") {
                  this.settings[key] = "";
                } else {
                  this.settings[key] = (key === 'description') ? String(s[key]).replace(/\n/g, '<br>') : String(s[key]);
                }
              }
            }
          });
        }
      } catch (e) { console.warn("[REVIEW-IT] 기본 설정을 유지합니다."); }
    },

    maskName(name) {
      if (!name || name === "고객") return "고객";
      name = name.trim();
      if (name.length <= 2) return name.charAt(0) + '*';
      if (name.length === 3) return name.charAt(0) + '*' + name.charAt(2);
      return name.substring(0, 2) + '**';
    },

    // 👇 이 메서드를 ReviewApp 안에 추가해 주세요!
    isValidImage(src) {
      if (!src || typeof src !== 'string') return false;
      const val = src.trim();
      if (!val || val === 'null' || val === 'undefined' || val === '[object Object]') return false;
      if (val.includes('rit_noimg.jpg')) return false;
      if (CONFIG.SPAM_KEYWORDS && CONFIG.SPAM_KEYWORDS.test(val)) return false;
      return true;
    },

    async _fetchAndSeparateContent(articleNo, boardNo = '4') {
      // (기존 스크래퍼 추출 로직 완벽히 유지 - 지면상 생략 없이 모두 보존됨)
      try {
        const res = await fetch(`/board/product/read.html?board_no=${boardNo}&no=${articleNo}`);
        if (!res.ok) throw new Error("Network response was not ok");
        const html = await res.text();
        const doc = new DOMParser().parseFromString(html, 'text/html');

        let extractedStar = null;
        const starImg = doc.querySelector('img[src*="icon-star-rating"]');
        if (starImg) {
          const match = starImg.getAttribute('src').match(/icon-star-rating(\d+)/);
          if (match && match[1]) extractedStar = parseInt(match[1], 10);
        }

        const readArea = doc.querySelector('.xans-board-read-4, .xans-board-read, #board_read');
        let extractedSubject = null;
        let extractedDate = null;
        let extractedWriter = null;

        if (readArea) {
          const titleEl = readArea.querySelector('.head h3, .head h2, .title h3, .title h2, .title p, .boardView .title, td.subject');
          if (titleEl) {
            let tempTitle = titleEl.innerText.replace(/^제목\s*:?\s*/i, '').trim();
            extractedSubject = tempTitle.split('\n')[0].replace(/\s+/g, ' ').trim();
          }

          const dateEl = readArea.querySelector('.date, .write-date, td.date, .info .date, .boardView .date');
          if (dateEl) {
            const rawDate = dateEl.innerText.trim();
            const dateMatch = rawDate.match(/\d{4}\s*[-./]\s*\d{2}\s*[-./]\s*\d{2}/);
            if (dateMatch) extractedDate = dateMatch[0].replace(/\s/g, '').replace(/[\./]/g, '-');
          }

          let writerEl = readArea.querySelector('.description .name, .head .name, .xans-board-read .name, .xans-board-read .writer, .boardView .name, td.writer, .etcArea .name');

          // ✅ 클래스 없는 기본 테이블 구조(<th>작성자</th><td>...</td>) 대응
          if (!writerEl) {
            const thList = readArea.querySelectorAll('th');
            for (const th of thList) {
              if (/작성자|글쓴이|writer/i.test(th.textContent)) {
                writerEl = th.nextElementSibling;
                break;
              }
            }
          }

          if (writerEl) {
            const clone = writerEl.cloneNode(true);
            clone.querySelectorAll('.displaynone').forEach(el => el.remove());

            // (ip:...) 및 관리자 화면에서 붙는 (아이디) 괄호 제거 → "SEREIN(ecudemo412143)" → "SEREIN"
            let nameText = clone.innerText
              .replace(/\(ip:.*?\)/gi, '')
              .replace(/\([^)]*\)/g, '')
              .trim();

            if (!nameText) {
              const adminImg = clone.querySelector('img');
              if (adminImg) {
                const alt = (adminImg.getAttribute('alt') || '').trim();
                const src = (adminImg.getAttribute('src') || '').toLowerCase();
                if (alt && !/등급|레벨|icon/i.test(alt)) {
                  nameText = alt;
                } else if (/admin|staff|master|manager|ico_admin|operator/i.test(src)) {
                  nameText = CONFIG.MALL_NAME || '관리자';
                }
              }
            }

            if (nameText) extractedWriter = nameText;
          }

        }

        let extractedProductNo = null;
        let extractedProductName = null;
        let extractedProductImg = null;

        const prdInfoArea = doc.querySelector('.ec-board-prdinfo, .prdInfo, .boardItem, .product-info, .typeProduct, .xans-board-product');

        if (prdInfoArea) {
          const aTag = prdInfoArea.querySelector('a[href*="product_no="]');
          if (aTag) {
            const match = aTag.getAttribute('href').match(/product_no=(\d+)/);
            if (match && match[1]) extractedProductNo = match[1];
          }

          const safeNameEl = prdInfoArea.querySelector('.prdName, .product-name, .info_name, .prd-name, .ec-board-prdinfo h3, .prdInfo h3, td.product a');
          if (safeNameEl) extractedProductName = safeNameEl.innerText.trim();
        }

        const normalizeImageUrl = (src) => {
          if (!src || typeof src !== 'string') return null;
          const value = src.trim();
          if (!value || value === 'null' || value === 'undefined' || value === '[object Object]' || value.includes('rit_noimg.jpg') || /star|icon|btn|logo|dummy|ec2-common|echosting/i.test(value)) return null;
          return value.startsWith('//') ? 'https:' + value : value.startsWith('/') ? window.location.origin + value : value;
        };

        if (prdInfoArea) {
          const productImgEl = prdInfoArea.querySelector('img[data-src], img[data-original], img[data-image], img[data-lazy], img[src]');
          if (productImgEl) {
            const src = productImgEl.getAttribute('data-src') || productImgEl.getAttribute('data-original') || productImgEl.getAttribute('data-image') || productImgEl.getAttribute('data-lazy') || productImgEl.getAttribute('src');
            extractedProductImg = normalizeImageUrl(src);
          }
        }

        if (!extractedProductImg && prdInfoArea) {
          const bgEl = prdInfoArea.querySelector('[style*="background-image"]');
          if (bgEl) {
            const match = bgEl.style.backgroundImage.match(/url\(["']?(.*?)["']?\)/);
            if (match && match[1]) extractedProductImg = normalizeImageUrl(match[1]);
          }
        }

        if (!extractedProductNo) {
          const fallbackLink = doc.querySelector('a[href*="/product/detail.html?product_no="], a[href*="product_no="]');
          if (fallbackLink) {
            const match = fallbackLink.getAttribute('href').match(/product_no=(\d+)/);
            if (match && match[1]) extractedProductNo = match[1];
          }
        }

        if (extractedProductName && extractedSubject) {
          let tempName = extractedProductName.replace(/\s+/g, '');
          let tempSubj = extractedSubject.replace(/\s+/g, '');
          if (tempName === tempSubj || tempName.includes(tempSubj.replace('...', ''))) extractedProductName = null;
        }

        const contentArea = doc.querySelector('.view_content_raw, .detailField, .boardContent, .content-area, #board_read_content, .detail');
        const attachArea = doc.querySelector('.attachedImage, .thumbnail, ul.thumbnail, .boardView .attach');

        if (!contentArea && !attachArea) return { images: [], text: "", star: extractedStar, subject: extractedSubject, date: extractedDate, writer: extractedWriter };

        const extractedImages = [];
        const uniqueSet = new Set();

        const processImage = (src, elToRemove = null) => {
          if (!src || CONFIG.SPAM_KEYWORDS.test(src) || src.includes('.gif') || src.includes('blank')) {
            if (elToRemove) elToRemove.remove();
            return;
          }
          // ✅ /big/ 강제 치환 제거 (404 콘솔 에러 방지)
          let finalSrc = src.trim();
          finalSrc = finalSrc.startsWith('//') ? 'https:' + finalSrc : (finalSrc.startsWith('/') ? window.location.origin + finalSrc : finalSrc);
          if (!uniqueSet.has(finalSrc)) { uniqueSet.add(finalSrc); extractedImages.push(finalSrc); }
          if (elToRemove) elToRemove.remove();
        };


        if (contentArea) {
          contentArea.querySelectorAll('img').forEach(img => {
            const src = img.getAttribute('data-src') || img.getAttribute('data-original') || img.getAttribute('data-image') || img.getAttribute('data-lazy') || img.getAttribute('src');
            processImage(src, img);
          });
          contentArea.querySelectorAll('div[style*="background-image"]').forEach(div => {
            const match = div.style.backgroundImage.match(/url\(["']?(.*?)["']?\)/);
            if (match && match[1]) { processImage(match[1]); div.style.backgroundImage = 'none'; }
          });
        }

        if (attachArea) {
          attachArea.querySelectorAll('img').forEach(img => {
            const src = img.getAttribute('data-src') || img.getAttribute('data-original') || img.getAttribute('data-image') || img.getAttribute('data-lazy') || img.getAttribute('src');
            processImage(src, img);
          });
          attachArea.remove();
        }

        let cleanText = contentArea ? contentArea.innerHTML.trim() : "";
        if (cleanText === "" && extractedImages.length > 0) cleanText = "포토 리뷰입니다.";

        return { images: extractedImages, text: cleanText, star: extractedStar, subject: extractedSubject, date: extractedDate, writer: extractedWriter, productNo: extractedProductNo, productName: extractedProductName, productImg: extractedProductImg };
      } catch (e) { return null; }
    },

    async loadReviews() {
      try {
        let apiUrl = `https://review-it-tau.vercel.app/api/reviews?mall_id=${CONFIG.MALL_ID}`;
        if (CONFIG.PRODUCT_NO) apiUrl += `&product_no=${CONFIG.PRODUCT_NO}`;

        let res = await fetch(apiUrl);

        if (res.status === 403 || res.status === 429) {
          console.warn('[REVIEW-IT] 구독 상태 또는 트래픽 한도로 인해 위젯 노출이 제한되었습니다.');
          return false;
        }

        if (!res.ok) {
          console.error('[REVIEW-IT] 서버 연동 오류. 상태 코드:', res.status);
          return false;
        }

        let resData = await res.json();
        let list = resData.reviews || []; // 💡 핵심: .reviews 속성으로 배열 추출

        if ((!list || list.length === 0) && CONFIG.PRODUCT_NO) {
          const fallbackUrl = `https://review-it-tau.vercel.app/api/reviews?mall_id=${CONFIG.MALL_ID}`;
          const fbRes = await fetch(fallbackUrl);
          if (fbRes.status === 403 || fbRes.status === 429) return false;

          const fbData = await fbRes.json();
          list = fbData.reviews || []; // 💡 폴백 시에도 .reviews 로 추출

          if (list.length > 0) {
            this.settings.title = '다른 고객들의 베스트 리뷰';
            this.settings.description = '현재 상품의 리뷰를 기다리는 동안, 다른 구매자들의 생생한 후기를 먼저 확인해보세요!';
          }
        }

        if (!list || list.length === 0) return false;
        this.data = {};
        this.listOrder = [];

        const limitCount = this.settings.display_limit || 15;
        const processList = list.slice(0, limitCount);

        await Promise.all(
          processList.map(async (r) => {
            const id = String(r.id);
            const separateData = await this._fetchAndSeparateContent(r.article_no, r.board_no);

            let reviewImages = [];
            let productImage = null;

            if (separateData) {
              r.clean_text_body = this.cleanEditorText(separateData.text || r.content);
              if (Array.isArray(separateData.images)) reviewImages = separateData.images.filter(img => typeof img === 'string' && img.trim() !== '');
              if (separateData.star !== null && !isNaN(separateData.star)) r.stars = separateData.star;
              if (separateData.subject && separateData.subject.trim().length > 0) r.subject = separateData.subject;
              if (separateData.date) r.original_date = separateData.date;
              if (separateData.writer) r.author_name = separateData.writer;
              if (separateData.productNo) r.scraped_product_no = separateData.productNo;
              if (separateData.productName) r.scraped_product_name = separateData.productName;
              if (separateData.productImg) { r.scraped_product_img = separateData.productImg; productImage = separateData.productImg; }
            } else {
              r.clean_text_body = r.content || '리뷰 본문이 없습니다.';
            }

            if (reviewImages.length === 0) {
              if (Array.isArray(r.image_urls) && r.image_urls.length > 0) reviewImages = r.image_urls.filter(img => typeof img === 'string' && img.trim() !== '');
            }

            r.all_images = reviewImages;
            if (!productImage) productImage = r.scraped_product_img || r.product_image || r.product_img || null;
            r.scraped_product_img = productImage;

            if (r.subject === '포토 리뷰입니다.' || !r.subject) {
              const tempDiv = document.createElement('div');
              tempDiv.innerHTML = r.clean_text_body;
              const plainText = tempDiv.innerText.replace(/\s+/g, ' ').trim();
              if (plainText.length > 0) r.subject = plainText;
            }

            this.data[id] = r;
            this.listOrder.push(id);
          })
        );

        this.listOrder.sort((a, b) => new Date(this.data[b].created_at) - new Date(this.data[a].created_at));
        return true;
      } catch (e) {
        console.error('[REVIEW-IT] loadReviews 오류:', e);
        return false;
      }
    },



    renderWidget() {
      const container = document.getElementById('review-it-widget') || document.getElementById('rit-widget-container');
      if (!container) return;

      const getFormattedTitle = (rawTitle) => {
        const text = rawTitle || '';
        if (!text) return '';
        const words = text.split(' ');
        if (words.length <= 1) return text;
        const lastWord = words.pop();
        const prefix = words.join(' ');
        return `${prefix} <span class="rit-title-point">${lastWord}</span>`;
      };

      const isGrid = this.settings.display_type === 'grid';
      const limit = this.settings.display_limit || 15;
      const reviews = this.listOrder.slice(0, limit);

      const pcCols = isGrid ? (parseInt(this.settings.grid_rows_desktop) || 5) : 5;
      const moCols = isGrid ? (parseInt(this.settings.grid_rows_mobile) || 2) : 2.2;

      let mainHtml = `
      ${this.settings.is_header_enabled !== false
          ? `<div class="rit-header-area" style="text-align:center; margin-bottom:30px;">
                ${this.settings.tagline ? `<div class="rit-tagline" style="font-weight:700; text-transform:uppercase; letter-spacing:2px; margin-bottom:5px;">${this.settings.tagline}</div>` : ''}
                ${this.settings.title ? `<h2 class="rit-main-title" style="margin:0;">${getFormattedTitle(this.settings.title)}</h2>` : ''}
                ${(this.settings.tagline || this.settings.title) ? `<div class="rit-line" style="width:30px; height:1px; background:#cbcbcb; margin:15px auto;"></div>` : ''}
                ${this.settings.description ? `<p class="rit-desc" style="font-size:14px; color:#444; word-break:keep-all; margin:0 auto; max-width:80%;">${this.settings.description}</p>` : ''}
              </div>`
          : ''
        }

      ${isGrid
          ? `<div class="rit-main-grid-layout" style="--pc-cols: ${pcCols}; --mo-cols: ${Math.floor(moCols)};">
                ${reviews.map(id => this.getCardHTML(id)).join('')}
              </div>`
          : `<div class="swiper rit-main-swiper">
                <div class="swiper-wrapper">
                  ${reviews.map(id => `<div class="swiper-slide">${this.getCardHTML(id)}</div>`).join('')}
                </div>
              </div>`
        }
        `;

      container.innerHTML = mainHtml;

      if (!isGrid && window.Swiper) {
        const getSwiperConfig = () => {
          const isPc = window.innerWidth >= 1024;
          return {
            slidesPerView: isPc ? pcCols : moCols,
            spaceBetween: isPc ? 20 : 12,
            loop: true,
            loopedSlides: isPc ? pcCols * 2 : moCols * 2,
            speed: 4000,
            freeMode: false,
            autoplay: {
              delay: 0,
              disableOnInteraction: false,
              pauseOnMouseEnter: true
            },
            allowTouchMove: true,
            grabCursor: true,
            observer: true,
            observeParents: true,
            roundLengths: true
          };
        };


        let ritSwiper = new Swiper('.rit-main-swiper', getSwiperConfig());
        let isDesktopLast = window.innerWidth >= 1024;

        window.addEventListener('resize', () => {
          const isDesktopNow = window.innerWidth >= 1024;
          if (isDesktopLast !== isDesktopNow) {
            isDesktopLast = isDesktopNow;
            if (ritSwiper && ritSwiper.destroy) ritSwiper.destroy(true, true);
            ritSwiper = new Swiper('.rit-main-swiper', getSwiperConfig());
          }
        });

        document.addEventListener("visibilitychange", () => {
          if (document.hidden) {
            if (ritSwiper && ritSwiper.autoplay) ritSwiper.autoplay.stop();
          } else {
            if (ritSwiper && ritSwiper.autoplay) ritSwiper.autoplay.start();
          }
        });
      }
      this.initModal();

      this.pruneDeadProductChips(container); // ✅ 죽은 상품 칩 백그라운드 자동 제거

    },

    initModal() {
      let modalContainer = document.getElementById('ritModal');
      if (modalContainer) return;

      modalContainer = document.createElement('div');
      modalContainer.id = 'ritModal';
      modalContainer.className = 'rit-modal-container';
      modalContainer.style.display = 'none';
      modalContainer.innerHTML = `
      <div class="rit-modal-bg" onclick="ReviewApp.closeModal()"></div>
      
      <button class="rit-nav-btn rit-nav-prev" onclick="ReviewApp.navigateReview(-1)" style="position:fixed; left:3%; top:50%; transform:translateY(-50%); background:transparent; border:none; font-size:60px; cursor:pointer; color:#fff; z-index:9999; text-shadow: 0 4px 10px rgba(0,0,0,0.4);">&#10094;</button>
      <button class="rit-nav-btn rit-nav-next" onclick="ReviewApp.navigateReview(1)" style="position:fixed; right:3%; top:50%; transform:translateY(-50%); background:transparent; border:none; font-size:60px; cursor:pointer; color:#fff; z-index:9999; text-shadow: 0 4px 10px rgba(0,0,0,0.4);">&#10095;</button>

      <div class="rit-modal-window">
        <div class="rit-modal-header">
            <span class="rit-logo-text">${CONFIG.MALL_NAME}</span>
            <div class="rit-header-buttons">
              <button onclick="ReviewApp.toggleGrid()" class="btn-rit-grid">
              <svg viewBox="0 0 24 24">
                      <rect x="2" y="2" width="9" height="9" rx="1" />
                      <rect x="13" y="2" width="9" height="9" rx="1" />
                      <rect x="2" y="13" width="9" height="9" rx="1" />
                      <rect x="13" y="13" width="9" height="9" rx="1" />
                    </svg>GRID VIEW</button>
              <button onclick="ReviewApp.closeModal()" class="btn-rit-close">✕</button>
            </div>
        </div>
        <div class="rit-modal-body">
            <div id="ritDetailView" class="rit-flex-container">
              <div id="ritModalImg" class="rit-img-side"></div>
              <div class="rit-txt-side">
                <div id="ritMetaArea"></div>
                <h3 id="ritSubject" style="display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; text-overflow: ellipsis; line-height: 1.4; word-break: keep-all; margin-bottom: 15px;"></h3>
                <div id="ritContent" class="rit-body-text"></div>
                <div id="ritCommList"></div>
              </div>
            </div>
            <div id="ritGridView" class="rit-grid-overlay rit-hidden">
              <div id="ritGridInner" class="rit-grid-box-wrap"></div>
            </div>
        </div>
      </div>
    `;
      document.body.appendChild(modalContainer);
    },

    getCardHTML(id) {
      const d = this.data[id];

      // ==================================================
      // 이미지 유효성 검사 (더미 및 스팸 이미지 강력 차단)
      // ==================================================
      const isValidImage = (src) => {
        if (!src || typeof src !== 'string') {
          return false;
        }

        const value = src.trim();

        if (
          !value ||
          value === 'null' ||
          value === 'undefined' ||
          value === '[object Object]'
        ) {
          return false;
        }

        // 💡 핵심 방어 로직: 리뷰 이미지인 척하는 기본 이미지나 더미 이미지 원천 차단
        if (value.includes('rit_noimg.jpg')) return false;
        if (CONFIG.SPAM_KEYWORDS && CONFIG.SPAM_KEYWORDS.test(value)) return false;

        return true;
      };

      // ==================================================
      // 1순위 : 리뷰 첨부 이미지
      // ==================================================
      const reviewImg =
        Array.isArray(d.all_images)
          ? d.all_images.find(src => this.isValidImage(src))
          : null;

      // ==================================================
      // 2순위 : 상품 이미지 (칩에서 정상 노출되는 데이터 최우선 탐색)
      // ==================================================
      const productImg = [
        d.product_image,       // ✅ 1순위: 카페24 API 고해상도 정식 이미지
        d.product_img,
        d.scraped_product_img  // 3순위: 게시판 스크래핑 이미지 폴백
      ].find(src => this.isValidImage(src)) || null;

      const reviewImages = Array.isArray(d.all_images)
        ? d.all_images.filter(src => this.isValidImage(src))
        : [];

      const validImages = [...new Set(
        productImg ? [productImg, ...reviewImages] : reviewImages
      )];


      // ==================================================
      // 3순위 : 최후의 보루 (기본 썸네일)
      // ==================================================
      const thumb =
        reviewImg ||
        productImg ||
        CONFIG.DEFAULT_IMG;

      const rawName = (d.author_name ? d.author_name : (d.writer || '고객')).trim();

      const cleanMall = (CONFIG.MALL_NAME || CONFIG.mallName || '').trim().toLowerCase();
      const cleanRaw = rawName.toLowerCase();
      const isMallOwner = (cleanMall && cleanRaw.length >= 2 && (cleanRaw.includes(cleanMall) || cleanMall.includes(cleanRaw)))
        || CONFIG.ADMIN_KEYWORDS.some(k => cleanRaw.includes(k.toLowerCase()));



      const displayName = isMallOwner ? rawName : this.maskName(rawName);
      const avgScore = d.product_avg_score || d.stars || 5;
      const revCount = d.product_review_count;
      const reviewCountHtml = revCount ? `<span style="color:#e4e4e7; margin:0 2px;">|</span><span style="font-weight:500; color:#71717a;">리뷰 ${revCount.toLocaleString()}</span>` : '';

      const rawDate = d.original_date ? d.original_date : (d.created_at ? d.created_at.split('T')[0] : '');
      let formattedDate = rawDate;
      if (rawDate) {
        const dateObj = new Date(rawDate);
        if (!isNaN(dateObj)) {
          const yy = String(dateObj.getFullYear()).slice(-2);
          const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
          const dd = String(dateObj.getDate()).padStart(2, '0');
          formattedDate = `${yy}.${mm}.${dd} 작성`;
        }
      }

      const actualProductName = '상품 보기';
      const actualProductNo = d.scraped_product_no || d.product_no || '';
      const productLink = actualProductNo ? `/product/detail.html?product_no=${actualProductNo}` : '';

      // ✅ 방어 로직: 살아있는 상품일 때만 칩 노출
      const hasValidProduct = Boolean(productLink && (productImg || d.product_name || d.scraped_product_name));

      const productChipHtml = hasValidProduct ? `
        <div class="rit-product-chip" 
             data-rit-prd-chip="${actualProductNo}"
             onclick="ReviewApp.goProduct(event, '${actualProductNo}')" 
             onmouseover="this.style.background='#f1f5f9'" 
             onmouseout="this.style.background='#f8fafc'"
             style="display: flex; align-items: center; gap: 8px; background: #f8fafc; border: 1px solid #f1f5f9; padding: 6px 10px; border-radius: 6px; margin-bottom: 12px; transition: background 0.2s; cursor: pointer;">
          <img src="${productImg || CONFIG.DEFAULT_IMG}" style="width: 22px; height: 22px; border-radius: 4px; object-fit: cover; flex-shrink: 0;" alt="product" onerror="this.src='${CONFIG.DEFAULT_IMG}'">
          <span style="font-size: 11px; color: #475569; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${actualProductName}</span>
        </div>
      ` : '';



      const verifiedBadgeHtml = !isMallOwner ? `
      <span style="position: absolute; right: 8px; bottom: 8px; background: rgba(255,255,255,0.85); backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px); color: #3f3f46; padding: 4px 6px; border-radius: 4px; font-size: 9.5px; font-weight: 700; letter-spacing: -0.5px; z-index: 10; box-shadow: 0 2px 6px rgba(0,0,0,0.08);">구매 인증</span>
      ` : '';

      return `
      <div class="rit-card" onclick="ReviewApp.openModal('${id}')" style="position: relative; overflow: hidden; display: flex; flex-direction: column; border-radius: 12px; box-shadow: 0 4px 15px rgba(0,0,0,0.05); background:#fff; height: 100%; aspect-ratio: auto !important;">
        <div class="rit-card-img-container" style="position: relative; width: 100%; aspect-ratio: 1/1; flex-shrink: 0; display: flex; align-items: center; justify-content: center; z-index: 2; overflow: hidden; background: rgba(0,0,0,0.02);">
          <img src="${thumb}" class="rit-card-img" loading="lazy" 
              onerror="this.onerror=null; this.src='${productImg || CONFIG.DEFAULT_IMG}';"
              style="max-width: 100%; max-height: 100%; object-fit: cover; width: 100%; height: 100%; transition: transform 0.3s ease;">
          ${verifiedBadgeHtml}
        </div>

        <div class="rit-card-info" style="position: relative; z-index: 3; background: #fff; padding: 16px 14px; flex-grow: 1; display: flex; flex-direction: column; justify-content: flex-start;">
          <div style="display:flex; align-items:center; gap:5px; margin-bottom:8px; font-size:11px; font-weight:700; color:#52525b;">
             <span style="color:#fbbf24;">★</span>
             <span>${Number(avgScore).toFixed(1)}</span>
             ${reviewCountHtml}
          </div>
          <div class="rit-card-subject line-clamp-2 break-keep" style="font-size: 13px; line-height: 1.4; height: 2.8em; color: #222; margin-bottom: 12px; font-weight: 500; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;">${d.subject}</div>
          ${productChipHtml}
          <div class="rit-card-meta" style="border-top: 1px solid #f4f4f5; padding-top: 10px; margin-top: auto;">
            <div style="display: flex; align-items: center; gap: 6px; width: 100%; overflow: hidden;">
              <span style="font-size: 11px; color: #71717a; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 60%;">${displayName}</span>
              <span style="font-size: 10px; color: #e4e4e7; flex-shrink: 0;">|</span>
              <span style="font-size: 11px; color: #a1a1aa; flex-shrink: 0; white-space: nowrap;">${formattedDate}</span>
            </div>
          </div>
        </div>
      </div>`;
    },

    async openModal(id) {
      this.currentScrollY = window.pageYOffset;
      document.getElementById('ritModal').style.display = 'flex';
      document.body.style.cssText = `position:fixed; top:-${this.currentScrollY}px; width:100%; overflow:hidden;`;
      await this.renderDetail(id);
    },

    async renderDetail(id) {
      this.currentReviewId = id;
      const d = this.data[id];
      const imgSide = document.getElementById('ritModalImg');
      const contentSide = document.getElementById('ritContent');

      const rawDisplayName = (d.author_name ? d.author_name : (d.writer || '고객')).trim();
      const isMallOwner = CONFIG.MALL_NAME && (rawDisplayName === CONFIG.MALL_NAME.trim() || CONFIG.MALL_NAME.includes(rawDisplayName));
      const updatedDisplayName = isMallOwner ? rawDisplayName : this.maskName(rawDisplayName);

      document.getElementById('ritGridView').classList.add('rit-hidden');
      document.getElementById('ritDetailView').style.display = 'flex';
      contentSide.innerHTML = '<div class="rit-loading">리뷰를 불러오는 중입니다...</div>';

      if (!d.is_parsed) {
        const separateData = await this._fetchAndSeparateContent(d.article_no, d.board_no);
        if (separateData) {
          d.clean_text_body = separateData.text || d.content;
          d.all_images = (separateData.images && separateData.images.length > 0) ? separateData.images : d.all_images;
          if (separateData.date) d.original_date = separateData.date;
          if (separateData.writer) d.author_name = separateData.writer;
        }
        d.is_parsed = true;
      }

      const productImg = [
        d.product_image,       // ✅ 1순위: 카페24 API 고해상도 정식 이미지
        d.product_img,
        d.scraped_product_img  // 3순위: 게시판 스크래핑 이미지 폴백
      ].find(src => this.isValidImage(src)) || null;

      const reviewImages = Array.isArray(d.all_images)
        ? d.all_images.filter(src => this.isValidImage(src))
        : [];

      const validImages = [...new Set(
        productImg ? [productImg, ...reviewImages] : reviewImages
      )];


      if (validImages.length > 0) {
        const swiperControls = validImages.length > 1 ? `
          <div class="rit-fraction"></div>
          <div class="swiper-button-next"></div><div class="swiper-button-prev"></div>
        ` : '';

        imgSide.innerHTML = `
      <div class="swiper rit-modal-swiper" style="width:100%; height:100%;">
        <div class="swiper-wrapper">
          ${validImages.map(img => `
            <div class="swiper-slide" style="position: relative; overflow: hidden; background: #000; display:flex; align-items:center; justify-content:center; width: 100% !important; box-sizing: border-box;">
              <div style="position: absolute; inset: -20px; background-image: url('${img}'); background-size: cover; background-position: center; filter: blur(20px); opacity: 0.4; pointer-events: none;"></div>
              <img src="${img}" alt="review" 
                   onerror="
                    this.onerror=null; 
                    const slide = this.closest('.swiper-slide'); 
                    if(slide) slide.remove(); 
                    if(window.ritActiveModalSwiper && typeof window.ritActiveModalSwiper.update === 'function') { 
                      try { window.ritActiveModalSwiper.update(); } catch(e){} 
                    } 
                    if(!document.querySelector('.rit-modal-swiper .swiper-slide')) { 
                      document.getElementById('ritModalImg').innerHTML = \`<div class='rit-no-image'><span>REVIEW-IT</span></div>\`; 
                    }
                  "
                   style="position: relative; max-width: 100%; max-height: 100%; object-fit: contain; z-index: 1;">
            </div>
          `).join('')}
        </div>
        ${swiperControls}
      </div>`;

        if (window.Swiper) {
          if (window.ritActiveModalSwiper) {
            try {
              if (typeof window.ritActiveModalSwiper.destroy === 'function') {
                window.ritActiveModalSwiper.destroy(false, false);
              }
            } catch (e) { } finally {
              window.ritActiveModalSwiper = null;
            }
          }

          setTimeout(() => {
            window.ritActiveModalSwiper = new Swiper('.rit-modal-swiper', {
              pagination: validImages.length > 1 ? { el: '.rit-fraction', type: 'fraction' } : false,
              navigation: validImages.length > 1 ? { nextEl: '.swiper-button-next', prevEl: '.swiper-button-prev' } : false,
              centeredSlides: true,
              loop: validImages.length > 1,
              observer: true,
              observeParents: true,
              resizeObserver: true,
              watchOverflow: true
            });
          }, 50);
        }
      } else {
        imgSide.innerHTML = `<div class="rit-no-image"><span>REVIEW-IT</span></div>`;
      }

      const displayDate = d.original_date ? d.original_date : (d.created_at ? d.created_at.split('T')[0] : '');

      document.getElementById('ritMetaArea').innerHTML = `
        <div class="rit-meta-container">
          <div class="rit-meta-top">
            <span class="rit-author">${updatedDisplayName}</span> 
            <span class="rit-date">${displayDate}</span>
            <div class="rit-stars-gold"><img src="${CONFIG.STAR_PATH}${d.stars || 5}.svg" class="rit-star-img"></div>
          </div>
        </div>`;
      document.getElementById('ritSubject').innerText = d.subject;
      contentSide.innerHTML = this.cleanEditorText(d.clean_text_body || "본문이 없습니다.");

      this.loadComments(d.article_no, d.board_no, d);
    },

    navigateReview(direction) {
      const currentIndex = this.listOrder.indexOf(this.currentReviewId);
      if (currentIndex === -1) return;

      let nextIndex = currentIndex + direction;
      if (nextIndex < 0) nextIndex = this.listOrder.length - 1;
      if (nextIndex >= this.listOrder.length) nextIndex = 0;

      this.renderDetail(this.listOrder[nextIndex]);
    },

    toggleGrid() {
      const gv = document.getElementById('ritGridView');
      const gi = document.getElementById('ritGridInner');

      if (gv.classList.contains('rit-hidden')) {
        gv.classList.remove('rit-hidden');

        gi.innerHTML = this.listOrder.map(id => {
          const d = this.data[id];

          // 💡 [핵심] 스와이퍼/카드뷰와 동일한 이미지 유효성 검사 로직 추가 (더미/노이미지 차단)
          const isValidImage = (src) => {
            if (!src || typeof src !== 'string') return false;
            const val = src.trim();
            if (!val || val === 'null' || val === 'undefined' || val === '[object Object]') return false;
            if (val.includes('rit_noimg.jpg')) return false;
            if (CONFIG.SPAM_KEYWORDS && CONFIG.SPAM_KEYWORDS.test(val)) return false;
            return true;
          };

          // 💡 1순위: 유효한 상품 이미지 탐색
          const productImg = [
            d.product_image,       // ✅ 1순위: 카페24 API 고해상도 정식 이미지
            d.product_img,
            d.scraped_product_img  // 3순위: 게시판 스크래핑 이미지 폴백
          ].find(src => this.isValidImage(src)) || null;

          const reviewImages = Array.isArray(d.all_images)
            ? d.all_images.filter(src => this.isValidImage(src))
            : [];

          const validImages = [...new Set(
            productImg ? [productImg, ...reviewImages] : reviewImages
          )];


          // 💡 2순위: 유효한 리뷰 첨부 이미지 탐색

          const reviewImg = Array.isArray(d.all_images)
            ? d.all_images.find(src => this.isValidImage(src))
            : null;

          // 💡 최종 썸네일 결정
          // 상품 이미지 → 리뷰 이미지 → 최후의 보루 폴백

          const imgUrl =
            productImg ||
            reviewImg ||
            CONFIG.DEFAULT_IMG;
          return `
        <div class="rit-grid-thumb" onclick="ReviewApp.renderDetail('${id}')">
          <img
            src="${imgUrl}"
            onerror="this.onerror=null; this.src='${CONFIG.DEFAULT_IMG}';"
          >
        </div>
      `;
        }).join('');
      } else {
        gv.classList.add('rit-hidden');
      }
    },

    async loadComments(articleNo, boardNo, currentReviewData) {
      const commContainer = document.getElementById('ritCommList');
      if (!commContainer) return;
      commContainer.innerHTML = '<div style="padding:15px; text-align:center; font-size:12px; color:#999; border-top:1px solid #eee; margin-top:20px;">댓글 연결 중...</div>';

      try {
        const res = await fetch(`/board/product/read.html?board_no=${boardNo}&no=${articleNo}`);
        const html = await res.text();
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const selectors = ['.xans-board-commentlist li', '.boardComment li', '.commentList li', '.replyArea li', '[class*="comment"] li'].join(', ');
        const commentRows = doc.querySelectorAll(selectors);

        const comments = Array.from(commentRows).map(el => {
          let writer = (el.querySelector('.name, .writer, strong')?.innerText || "고객").trim();
          let isOfficial = false;

          const isAdminBadge = el.querySelector('img[src*="admin"], img[src*="staff"]');
          if (isAdminBadge || CONFIG.ADMIN_KEYWORDS.some(k => writer.includes(k)) || writer.includes(CONFIG.MALL_NAME) || CONFIG.MALL_NAME.includes(writer.replace(/\*/g, ''))) {
            isOfficial = true;
          } else {
            writer = this.maskName(writer);
          }

          const content = (el.querySelector('.comment, .content, span[id^="comment_"]')?.innerText || "").trim();
          const date = (el.querySelector('.date')?.innerText || "").trim();
          return { writer, content, date, isOfficial };
        }).filter(c => c.content.length > 0 && !c.content.includes('비밀번호'));

        this.renderComments(comments, articleNo, boardNo, currentReviewData);
      } catch (e) { commContainer.innerHTML = ''; }
    },

    renderComments(comments, articleNo, boardNo, currentReviewData) {
      const container = document.getElementById('ritCommList');
      if (!container) return;

      const rawProductNo =
        currentReviewData?.scraped_product_no ||
        currentReviewData?.product_no ||
        currentReviewData?.product_id ||
        currentReviewData?.prd_no ||
        currentReviewData?.rel_product_no;

      const cleanProductNo = rawProductNo ? String(rawProductNo).replace(/\D/g, '').trim() : null;
      const validProductNo = (cleanProductNo && cleanProductNo !== '0' && cleanProductNo !== '11') ? cleanProductNo : null;

      let shoppableBtnHtml = '';

      if (validProductNo) {
        const productUrl = `/product/detail.html?product_no=${validProductNo}`;

        const isValidImage = (src) => {
          if (!src || typeof src !== 'string') return false;
          const val = src.trim();
          if (!val || val === 'null' || val === 'undefined' || val === '[object Object]') return false;
          if (val.includes('rit_noimg.jpg')) return false;
          if (CONFIG.SPAM_KEYWORDS && CONFIG.SPAM_KEYWORDS.test(val)) return false;
          return true;
        };

        const validProductImg = [
          currentReviewData?.product_image,
          currentReviewData?.product_img,
          currentReviewData?.scraped_product_img
        ].find(src => this.isValidImage(src)) || null;

        // ✅ 방어 로직: 상품 이미지나 상품명이 확인된 경우에만 모달 내 상품 보기 버튼 생성
        const hasValidProduct = Boolean(validProductImg || currentReviewData?.product_name || currentReviewData?.scraped_product_name);

        if (hasValidProduct) {
          shoppableBtnHtml = `
            <a href="${productUrl}" data-rit-prd-chip="${validProductNo}" onclick="ReviewApp.goProduct(event, '${validProductNo}')" style="display:flex; align-items:center; gap:6px; background:#f8fafc; padding:5px 12px; border-radius:6px; border:1px solid #f1f5f9; text-decoration:none; transition:all 0.2s;">
               <img src="${validProductImg || CONFIG.DEFAULT_IMG}" onerror="this.onerror=null; this.src='${CONFIG.DEFAULT_IMG}';" style="width:16px; height:16px; border-radius:3px; object-fit:cover;">
               <span style="font-size:10.5px; font-weight:700; color:#475569;">상품 보기 〉</span>
            </a>
          `;
        }

      }


      const headerHtml = `
        <div class="rit-comm-head" style="margin-top:25px; border-top:1px solid #eee; padding-top:15px; margin-bottom:15px; display:flex; justify-content:space-between; align-items:center;">
          <h4 style="font-size:11px; font-weight:bold; letter-spacing:1px; text-transform:uppercase; color:#111; margin:0;">Comments <span style="color:#999; font-weight:normal;">(${comments.length})</span></h4>
          ${shoppableBtnHtml}
        </div>
      `;
      setTimeout(() => this.pruneDeadProductChips(container), 0);
      if (comments.length === 0) {
        container.innerHTML = headerHtml + `
        <div class="rit-no-comm" style="margin-top:10px; padding:20px; text-align:center;">
          <p style="font-size:12px; color:#bbb; font-weight:400; margin:0; letter-spacing:-0.5px;">
            운영자가 소식 확인 중입니다.<br>정성스러운 답변으로 곧 찾아뵐게요!
          </p>
        </div>`;
        return;
      }

      container.innerHTML = headerHtml + comments.map(c => {
        const fontColor = c.isOfficial ? '#000' : '#111';
        const bgStyle = c.isOfficial ? 'background:#f0f4f8; border:1px solid #e2e8f0;' : 'background:#f9f9f9; border:1px solid transparent;';

        return `
        <div class="rit-comm-item" style="margin-bottom:10px; ${bgStyle} padding:14px; border-radius:10px; font-size:12px;">
          <div style="font-weight:800; margin-bottom:6px; display:flex; justify-content:space-between; align-items:center;">
            <span style="color:${fontColor};">${c.writer} ${c.isOfficial ? '<span style="color:#3b82f6; margin-left:2px;">✓</span>' : ''}</span>
            <span style="font-weight:400; color:#bbb; font-size:11px;">${c.date}</span>
          </div>
          <div style="color:#444; font-weight:400; line-height:1.5;">${c.content}</div>
        </div>
      `;
      }).join('');
    },

    closeModal() {
      document.getElementById('ritModal').style.display = 'none';
      document.body.style.cssText = "";
      window.scrollTo(0, this.currentScrollY);
    },

    injectCSS() {
      if (!document.getElementById('rit-css-link')) {
        const link = document.createElement('link');
        link.id = 'rit-css-link';
        link.rel = 'stylesheet';
        link.href = 'https://review-it-tau.vercel.app/review-it.css';
        document.head.appendChild(link);
      }
    }
  };

  window.ReviewApp = ReviewApp;
  if (document.readyState === 'complete') ReviewApp.init();
  else window.addEventListener('DOMContentLoaded', () => ReviewApp.init());
})(window);