(function() {
      var raw = localStorage.getItem('user') || sessionStorage.getItem('user');
      if (!raw) { window.currentUser = null; return; }
      try {
        var u = JSON.parse(raw);
        if (u && typeof u === 'object') {
          var safe = {
            username: u.username,
            nickname: u.nickname,
            avatar: u.avatar,
            role: u.role
          };
          if (u.id !== undefined) safe.id = u.id;
          window.currentUser = safe;
          var cleaned = JSON.stringify(safe);
          if (localStorage.getItem('user') === raw) localStorage.setItem('user', cleaned);
          if (sessionStorage.getItem('user') === raw) sessionStorage.setItem('user', cleaned);
        } else {
          window.currentUser = u;
        }
      } catch (e) { window.currentUser = null; }
    })();
    let currentUser = window.currentUser;

    (function() {
      const toggle = document.getElementById('navToggle');
      const links = document.getElementById('navLinks');
      if (!toggle || !links) return;
      let backdrop = document.querySelector('.nav-drawer-backdrop');
      if (!backdrop) {
        backdrop = document.createElement('div');
        backdrop.className = 'nav-drawer-backdrop';
        document.body.appendChild(backdrop);
      }
      function close() {
        links.classList.remove('mobile-open');
        backdrop.classList.remove('show');
        toggle.setAttribute('aria-expanded', 'false');
        document.body.style.overflow = '';
      }
      function open() {
        links.classList.add('mobile-open');
        backdrop.classList.add('show');
        toggle.setAttribute('aria-expanded', 'true');
      }
      toggle.addEventListener('click', function(e) {
        e.stopPropagation();
        if (links.classList.contains('mobile-open')) {
          close();
        } else {
          open();
        }
      });
      backdrop.addEventListener('click', close);
      links.addEventListener('click', function(e) {
        if (e.target.closest('a')) close();
      });
    })();

    (function() {
      const btn = document.getElementById('backToTop');
      if (!btn) return;
      btn.addEventListener('click', function() {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
      window.addEventListener('scroll', function() {
        if (window.scrollY > 600) {
          btn.style.display = 'flex';
        } else {
          btn.style.display = 'none';
        }
      });
    })();

    (function() {
      const tabProfile = document.getElementById('tabProfile');
      if (tabProfile) tabProfile.style.display = '';
    })();

    (function() {
      window.showUserProfileModal = function(userId) {
        var modal = document.getElementById('userProfileModal');
        var body = document.getElementById('userProfileModalBody');
        if (!modal || !body) {
          alert('弹窗元素不存在');
          return;
        }

        modal.classList.add('show');
        document.body.style.overflow = 'hidden';
        body.innerHTML = '<div style="text-align:center;padding:40px;">加载中...</div>';

        var controller = (typeof AbortController !== 'undefined') ? new AbortController() : null;
        var timeoutId = setTimeout(function() {
          if (controller) controller.abort();
        }, 5000);

        var fetchOpts = { method: 'GET' };
        if (controller) fetchOpts.signal = controller.signal;

        fetch('/api/posts/users/' + userId, fetchOpts)
          .then(function(res) {
            clearTimeout(timeoutId);
            if (res.status === 200) {
              return res.json();
            }
            throw new Error('HTTP ' + res.status);
          })
          .then(function(data) {
            if (data.code === 200) {
              var user = data.data;
              var avatar = user.avatar || '/img/default-avatar.png';
              var titlesHtml = '';
              if (user.titles && user.titles.length > 0) {
                titlesHtml = '<div style="display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin-bottom:16px;">';
                user.titles.forEach(function(t) {
                  titlesHtml += '<span style="padding:4px 10px;border-radius:20px;font-size:0.75rem;background:' + escapeHtml(t.title_bg || 'rgba(255,107,157,0.1)') + ';color:' + escapeHtml(t.title_color || '#FF6B9D') + ';">' + escapeHtml(t.icon || '') + ' '  + escapeHtml(t.title_name) + '</span>';
                });
                titlesHtml += '</div>';
              }
              body.innerHTML =
                '<div style="text-align:center;padding:20px;">' +
                '<img src="' + escapeHtml(avatar) + '" style="width:80px;height:80px;border-radius:50%;object-fit:cover;border:3px solid var(--border-light,#E2E8F0);margin-bottom:16px;" onerror="this.src=\'/uploads/avatars/default.png\'">' +
                '<div style="font-size:1.2rem;font-weight:600;margin-bottom:8px;">' + escapeHtml(user.nickname || '同学') + '</div>' +
                titlesHtml +
                '<div style="display:flex;justify-content:center;gap:24px;padding:16px 0;border-top:1px solid var(--border-light,#E2E8F0);border-bottom:1px solid var(--border-light,#E2E8F0);">' +
                '<div style="text-align:center;"><div style="font-size:1.3rem;font-weight:700;">' + user.post_count + '</div><div style="font-size:0.8rem;color:var(--text-light,#94A3B8);margin-top:4px;">发布动态</div></div>' +
                '<div style="text-align:center;"><div style="font-size:1.3rem;font-weight:700;">' + user.comment_count + '</div><div style="font-size:0.8rem;color:var(--text-light,#94A3B8);margin-top:4px;">收到评论</div></div>' +
                '</div>' +
                '</div>';
            } else {
              body.innerHTML = '<div style="text-align:center;padding:40px;color:var(--danger,#EF4444);">' + (data.message || '加载失败') + '</div>';
            }
          })
          .catch(function(err) {
            clearTimeout(timeoutId);
            console.error('用户资料加载失败:', err);
            if (err && err.name === 'AbortError') {
              if (typeof showToast === 'function') showToast('网络不稳定,请稍后重试', 'error');
              body.innerHTML = '<div style="text-align:center;padding:40px;color:var(--danger,#EF4444);">请求超时</div>';
            } else {
              if (typeof showToast === 'function') showToast('网络不稳定,请稍后重试', 'error');
              body.innerHTML = '<div style="text-align:center;padding:40px;color:var(--danger,#EF4444);">网络错误</div>';
            }
          });
      };

      window.closeUserProfileModal = function() {
        var modal = document.getElementById('userProfileModal');
        if (modal) {
          modal.classList.remove('show');
          document.body.style.overflow = '';
        }
      };

      document.addEventListener('click', function(e) {
        var modal = document.getElementById('userProfileModal');
        if (modal && e.target === modal) {
          closeUserProfileModal();
        }
      });

    })();

    (function() {
      const el = document.getElementById('gaokaoCountdown');
      const sideEl = document.getElementById('sideGaokaoCountdown');
      const progressBar = document.getElementById('progressBar');
      const progressText = document.getElementById('progressText');
      const sideGaokao = document.getElementById('sideGaokao');
      const sideGaokaoTitle = sideGaokao ? sideGaokao.querySelector('.side-card-title') : null;
      const sideGaokaoIcon = sideGaokao ? sideGaokao.querySelector('.side-card-icon') : null;

      const gaokaoCard = document.getElementById('gaokaoCard');
      const gaokaoCardText = gaokaoCard ? gaokaoCard.querySelector('.quick-card-text') : null;
      const gaokaoCardIcon = gaokaoCard ? gaokaoCard.querySelector('.quick-card-icon') : null;

      const examOrder = ['spring', 'level', 'gaokao'];
      const countdown = window.ExamCountdown;
      let currentMode = countdown.getCountdown('auto').mode;
      let autoSwitchInterval = null;

      function update() {
        const exam = countdown.getCountdown(currentMode);
        const diff = exam.milliseconds;
        const totalDays = 365;
        const days = Math.floor(diff / (1000 * 60 * 60 * 24));
        const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
        const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));

        const isMobile = window.innerWidth <= 768;
        const displayText = isMobile ? (days + '天' + hours + '时' + minutes + '分') : (days + '天' + hours + '时');

        if (el) el.textContent = displayText;
        if (sideEl) sideEl.textContent = displayText;

        if (sideGaokaoTitle) sideGaokaoTitle.textContent = exam.label + '倒计时';
        sideGaokao.title = (exam.expected ? '预计 ' : '') + exam.dateLabel + ' · 点击切换考试';
        // 倒计时复用固定的日历 SVG。

        if (gaokaoCardText) gaokaoCardText.textContent = exam.label + '倒计时';


        const elapsed = totalDays - days;
        const percent = Math.max(0, Math.min(100, (elapsed / totalDays) * 100));

        if (progressBar) {
          const circumference = 2 * Math.PI * 45;
          const offset = circumference * (1 - percent / 100);
          progressBar.style.strokeDashoffset = offset;
        }

        if (progressText) progressText.textContent = Math.round(percent) + '%';
      }

      function switchMode() {
        const idx = examOrder.indexOf(currentMode);
        currentMode = examOrder[(idx + 1) % examOrder.length];
        update();
      }

      function resetAutoSwitch() {
        if (autoSwitchInterval) clearInterval(autoSwitchInterval);
        autoSwitchInterval = setInterval(switchMode, 6000);
      }

      update();
      setInterval(update, 60000);
      resetAutoSwitch();

      if (gaokaoCard) {
        gaokaoCard.style.cursor = 'pointer';
        gaokaoCard.addEventListener('click', function(e) {
          e.preventDefault();
          switchMode();
          resetAutoSwitch();
          gaokaoCard.style.transform = 'scale(0.95)';
          setTimeout(() => { gaokaoCard.style.transform = ''; }, 140);
        });
      }

      if (sideGaokao) {
        sideGaokao.style.cursor = 'pointer';
        sideGaokao.addEventListener('click', function() {
          switchMode();
          resetAutoSwitch();
          sideGaokao.style.transform = 'scale(0.96)';
          setTimeout(() => { sideGaokao.style.transform = ''; }, 140);
        });
      }
    })();

    (function() {
      const el = document.getElementById('hitokotoText');
      const sideEl = document.getElementById('sideHitokotoText');
      const authorEl = document.getElementById('hitokotoAuthor');
      const fromEl = document.getElementById('hitokotoFrom');
      const refreshBtn = document.getElementById('refreshHitokoto');
      const sideHitokoto = document.getElementById('sideHitokoto');

      function load() {
        if (refreshBtn) {
          refreshBtn.classList.add('spinning');
        }

        fetch('/api/proxy/hitokoto')
          .then(function(r) { return r.json(); })
          .then(function(resp) {
            const data = (resp && resp.data) ? resp.data : resp;
            if (data && data.hitokoto) {
              const text = data.hitokoto;
              const displayText = text.length > 20 ? text.substring(0, 20) + '…' : text;

              if (el) el.textContent = displayText;
              if (sideEl) sideEl.textContent = displayText;
              if (authorEl) authorEl.textContent = '— ' + (data.from || '未知');
              if (fromEl) fromEl.textContent = data.type ? getTypeName(data.type) : '';
            } else {
              const fallback = '生活明朗，万物可爱';
              if (el) el.textContent = fallback;
              if (sideEl) sideEl.textContent = fallback;
            }

            if (refreshBtn) {
              setTimeout(() => {
                refreshBtn.classList.remove('spinning');
              }, 300);
            }
          })
          .catch(function() {
            const fallback = '生活明朗，万物可爱';
            if (el) el.textContent = fallback;
            if (sideEl) sideEl.textContent = fallback;

            if (refreshBtn) {
              refreshBtn.classList.remove('spinning');
            }
          });
      }

      function getTypeName(type) {
        const types = {
          'a': '动画',
          'b': '漫画',
          'c': '游戏',
          'd': '文学',
          'e': '原创',
          'f': '来自网络',
          'g': '其他',
          'h': '影视',
          'i': '诗词',
          'j': '网易云',
          'k': '哲学',
          'l': '抖机灵'
        };
        return types[type] || '';
      }

      setTimeout(load, 100);

      if (refreshBtn) {
        refreshBtn.addEventListener('click', function(e) {
          e.stopPropagation();
          if (sideEl) sideEl.textContent = '加载中...';
          load();
        });
      }

      if (sideHitokoto) {
        sideHitokoto.addEventListener('click', function(e) {
          if (e.target !== refreshBtn) {
            if (sideEl) sideEl.textContent = '加载中...';
            load();
          }
        });
      }

      var hitokotoCard = document.getElementById('hitokotoCard');
      if (hitokotoCard) {
        hitokotoCard.addEventListener('click', function(e) {
          e.preventDefault();
          if (el) el.textContent = '加载中...';
          load();
        });
      }
    })();

    (function() {
      const weatherTemp = document.getElementById('weatherTemp');
      const weatherIcon = document.getElementById('weatherIcon');
      const weatherCondition = document.getElementById('weatherCondition');
      const weatherHumidity = document.getElementById('weatherHumidity');
      const weatherWind = document.getElementById('weatherWind');
      const sideWeather = document.getElementById('sideWeather');
      const weatherTitle = sideWeather ? sideWeather.querySelector('.side-card-title') : null;

      function getWeatherIcon(code) {
        var name = code === 0 ? 'sun' : code >= 95 ? 'storm' :
          ((code >= 71 && code <= 77) || code === 85 || code === 86) ? 'snow' :
          code >= 51 ? 'rain' : (code === 4 || code >= 45) ? 'fog' : 'cloud';
        return '<svg class="home-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><use href="/images/home-icons.svg?v=42b9996fd8e0#' + name + '"></use></svg>';
      }

      function getWeatherText(code) {
        var weatherMap = {
          0: '晴',
          1: '晴间多云',
          2: '多云',
          3: '阴天',
          4: '霾',
          45: '雾',
          48: '霜雾',
          51: '毛毛雨',
          53: '毛毛雨',
          55: '毛毛雨',
          56: '冻毛毛雨',
          57: '冻毛毛雨',
          61: '小雨',
          63: '中雨',
          65: '大雨',
          66: '冻雨',
          67: '冻雨',
          68: '雨夹雪',
          71: '小雪',
          73: '中雪',
          75: '大雪',
          77: '雪粒',
          80: '阵雨',
          81: '中阵雨',
          82: '强阵雨',
          85: '阵雪',
          86: '强阵雪',
          95: '雷暴',
          96: '雷暴+冰雹',
          99: '强雷暴+冰雹'
        };
        return weatherMap[code] || '多云';
      }

      function getCityName(city) {
        var cityMap = {
          'Shanghai': '当地',
          'Beijing': '北京',
          'Guangzhou': '广州',
          'Shenzhen': '深圳',
          'Hangzhou': '杭州',
          'Nanjing': '南京',
          'Chengdu': '成都',
          'Wuhan': '武汉',
          'Xi\'an': '西安',
          'Chongqing': '重庆',
          'Tianjin': '天津',
          'Suzhou': '苏州',
          'Zhengzhou': '郑州',
          'Changsha': '长沙',
          'Qingdao': '青岛',
          'Dalian': '大连',
          'Ningbo': '宁波',
          'Xiamen': '厦门',
          'Hefei': '合肥'
        };
        return cityMap[city] || city;
      }

      var weatherLoading = false;

      function isValidWeatherPayload(data) {
        var current = data && data.current;
        return !!(current && [current.temperature_2m, current.relative_humidity_2m,
          current.weather_code, current.wind_speed_10m].every(function(value) {
            return typeof value === 'number' && Number.isFinite(value);
          }));
      }

      function fetchWeather() {
        return new Promise(function(resolve, reject) {
          var settled = false;
          var controller = typeof AbortController === 'function' ? new AbortController() : null;
          var timeoutId = setTimeout(function() {
            if (controller) controller.abort();
            if (!settled) {
              settled = true;
              reject(new Error('天气请求超时'));
            }
          }, 7000);
          fetch('/api/weather', controller ? { signal: controller.signal } : undefined)
            .then(function(response) {
              return response.text().then(function(raw) { return { response: response, raw: raw }; });
            })
            .then(function(payload) {
              if (!settled) {
                settled = true;
                resolve(payload);
              }
            })
            .catch(function(error) {
              if (!settled) {
                settled = true;
                reject(error);
              }
            })
            .finally(function() { clearTimeout(timeoutId); });
        });
      }

      function load() {
        if (weatherLoading) return;
        weatherLoading = true;
        if (weatherCondition) weatherCondition.textContent = '加载中...';
        fetchWeather()
          .then(function(payload) {
            var r = payload.response;
            var raw = payload.raw;
            if (!r.ok) throw new Error('天气接口暂时不可用（HTTP ' + r.status + '）');
            var data;
            try { data = JSON.parse(raw); } catch (e) { throw new Error('天气接口返回了HTML或无效内容'); }
            if (!isValidWeatherPayload(data)) throw new Error('天气接口数据格式异常');
            return data;
          })
          .then(function(data) {
            let city = data.city ? getCityName(data.city) : '当地';
            const current = data.current;
            if (weatherTemp) weatherTemp.textContent = Math.round(Number(current.temperature_2m)) + '°';
            if (weatherIcon) weatherIcon.innerHTML = getWeatherIcon(Number(current.weather_code));
            if (weatherCondition) {
              const condition = getWeatherText(current.weather_code);
              weatherCondition.textContent = data.stale ? condition + ' · 最近一次' : condition;
            }
            if (weatherHumidity) weatherHumidity.textContent = Math.round(Number(current.relative_humidity_2m)) + '%';
            if (weatherWind) weatherWind.textContent = Math.round(current.wind_speed_10m) + ' km/h';
            if (weatherTitle) weatherTitle.textContent = city + '天气';
          })
          .catch(showDefaultWeather)
          .finally(function() {
            weatherLoading = false;
          });
      }

      function showDefaultWeather() {
        if (weatherTitle) weatherTitle.textContent = '当地天气';
        if (weatherTemp) weatherTemp.textContent = '--°';
        if (weatherIcon) weatherIcon.innerHTML = getWeatherIcon(2);
        if (weatherCondition) weatherCondition.textContent = '天气暂时不可用，点击重试';
        if (weatherHumidity) weatherHumidity.textContent = '--%';
        if (weatherWind) weatherWind.textContent = '-- km/h';
      }

      setTimeout(load, 100);

      if (sideWeather) {
        if (sideWeather.tagName !== 'BUTTON' && sideWeather.tagName !== 'A') {
          sideWeather.setAttribute('role', 'button');
          sideWeather.setAttribute('tabindex', '0');
        }
        sideWeather.addEventListener('click', function() {
          load();
        });
        sideWeather.addEventListener('keydown', function(event) {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          load();
        });
      }
    })();

    (function() {
      const modal = document.getElementById('imagePreviewModal');
      const previewImg = document.getElementById('imagePreviewImg');
      const closeBtn = document.getElementById('imagePreviewClose');
      const prevBtn = document.getElementById('imagePreviewPrev');
      const nextBtn = document.getElementById('imagePreviewNext');
      const counter = document.getElementById('imagePreviewCounter');

      let currentImages = [];
      let currentIndex = 0;

      window.previewImage = function(imgSrc, allImages, index) {
        if (!modal) return;

        if (allImages && allImages.length > 0) {
          currentImages = allImages;
          currentIndex = index || 0;
        } else {
          currentImages = [imgSrc];
          currentIndex = 0;
        }

        updatePreview();
        modal.style.display = 'flex';
        setTimeout(function() {
          modal.classList.add('show');
        }, 10);
        document.body.style.overflow = 'hidden';
      };

      function updatePreview() {
        if (!previewImg || currentImages.length === 0) return;
        previewImg.src = currentImages[currentIndex];
        if (counter) {
          counter.textContent = (currentIndex + 1) + ' / ' + currentImages.length;
        }

        if (prevBtn) prevBtn.style.display = currentImages.length > 1 ? 'flex' : 'none';
        if (nextBtn) nextBtn.style.display = currentImages.length > 1 ? 'flex' : 'none';
      }

      function closePreview() {
        if (!modal) return;
        modal.classList.remove('show');
        setTimeout(function() {
          modal.style.display = 'none';
        }, 300);
        document.body.style.overflow = '';
      }

      function prevImage() {
        if (currentImages.length <= 1) return;
        currentIndex = (currentIndex - 1 + currentImages.length) % currentImages.length;
        updatePreview();
      }

      function nextImage() {
        if (currentImages.length <= 1) return;
        currentIndex = (currentIndex + 1) % currentImages.length;
        updatePreview();
      }

      if (closeBtn) closeBtn.addEventListener('click', closePreview);
      if (prevBtn) prevBtn.addEventListener('click', function(e) { e.stopPropagation(); prevImage(); });
      if (nextBtn) nextBtn.addEventListener('click', function(e) { e.stopPropagation(); nextImage(); });
      if (modal) {
        modal.addEventListener('click', function(e) {
          if (e.target === modal) closePreview();
        });
      }

      document.addEventListener('keydown', function(e) {
        if (!modal || modal.style.display === 'none') return;
        if (e.key === 'Escape') closePreview();
        if (e.key === 'ArrowLeft') prevImage();
        if (e.key === 'ArrowRight') nextImage();
      });

      let touchStartX = 0;
      let touchEndX = 0;

      if (modal) {
        modal.addEventListener('touchstart', function(e) {
          touchStartX = e.changedTouches[0].screenX;
        }, { passive: true });

        modal.addEventListener('touchend', function(e) {
          touchEndX = e.changedTouches[0].screenX;
          var diff = touchStartX - touchEndX;
          if (Math.abs(diff) > 50) {
            if (diff > 0) nextImage();
            else prevImage();
          }
        }, { passive: true });
      }
    })();

    (function() {
      const defaultSiteName = '校园墙';
      const defaultSiteDesc = '校园信息交流平台';
      const CACHE_KEY = 'siteSettings';
      const CACHE_TTL = 3600 * 1000;

      try {
        const cachedRaw = localStorage.getItem(CACHE_KEY);
        if (cachedRaw) {
          const cached = JSON.parse(cachedRaw);
          if (cached && cached.__ts && (Date.now() - cached.__ts) < CACHE_TTL && cached.data) {
            applySiteSettings(cached.data);
          }
        }
      } catch(e) {}

      window.CampusWallSiteSettings.request()
        .then(function(data) {
          if (data.code === 200 && data.data) {
            const settings = data.data;
            localStorage.setItem(CACHE_KEY, JSON.stringify({ __ts: Date.now(), data: settings }));
            applySiteSettings(settings);
          }
        })
        .catch(function(err) {
          console.error('加载站点设置失败:', err);
        });

      function applySiteSettings(settings) {
        const siteName = settings.site_name || defaultSiteName;
        const siteDesc = settings.site_description || defaultSiteDesc;

        document.title = siteName + ' - ' + siteDesc;

        var metaDesc = document.querySelector('meta[name="description"]');
        if (metaDesc) metaDesc.setAttribute('content', siteName + ' — ' + siteDesc + '。匿名发帖畅所欲言，校园广播站点歌为你传递心声，快来体验吧！');

        var ogTitle = document.querySelector('meta[property="og:title"]');
        if (ogTitle) ogTitle.setAttribute('content', siteName + ' - ' + siteDesc);

        var ogDesc = document.querySelector('meta[property="og:description"]');
        if (ogDesc) ogDesc.setAttribute('content', '匿名发帖畅所欲言，校园广播站点歌为你传递心声，快来体验吧！');

        var ogSiteName = document.querySelector('meta[property="og:site_name"]');
        if (ogSiteName) ogSiteName.setAttribute('content', siteName);

        var navLogo = document.querySelector('.nav-logo');
        if (navLogo) navLogo.querySelector('span').textContent = siteName;

        var footerBrand = document.querySelector('.footer-brand');
        if (footerBrand) footerBrand.textContent = siteName;

      }
    })();
