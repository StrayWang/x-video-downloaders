// Twitter Video Downloader Content Script
class TwitterVideoDownloader {
  constructor() {
    this.observer = null;
    this.videoUrlCache = new Map();
    this.init();
  }

  init() {
    console.log('Twitter Video Downloader initialized');
    this.startObserving();
    this.interceptNetworkRequests();

    // Also process existing tweets on page load
    setTimeout(() => {
      this.processExistingTweets();
    }, 2000);
  }

  startObserving() {
    // Observe DOM changes to catch dynamically loaded tweets
    this.observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        mutation.addedNodes.forEach((node) => {
          if (node.nodeType === 1) { // Element node
            this.processTweetElement(node);
          }
        });
      });
    });

    this.observer.observe(document.body, {
      childList: true,
      subtree: true
    });
  }

  processExistingTweets() {
    // Process tweets that were already on the page
    const tweets = this.findTweetElements();
    tweets.forEach(tweet => this.processTweetElement(tweet));
  }

  findTweetElements() {
    // Multiple selectors to catch different tweet layouts
    const selectors = [
      '[data-testid="tweet"]',
      '[data-testid="tweetText"]',
      'article[data-testid="tweet"]',
      'div[data-testid="tweet"]'
    ];

    const tweets = [];
    selectors.forEach(selector => {
      const elements = document.querySelectorAll(selector);
      elements.forEach(el => tweets.push(el));
    });

    return [...new Set(tweets)]; // Remove duplicates
  }

  processTweetElement(element) {
    // Check if this element contains or is a tweet
    const tweet = element.closest('[data-testid="tweet"]') ||
                  element.querySelector('[data-testid="tweet"]') ||
                  (element.hasAttribute && element.getAttribute('data-testid') === 'tweet' ? element : null);

    if (tweet && this.hasVideo(tweet)) {
      this.addDownloadButton(tweet);
    }
  }

  hasVideo(tweet) {
    // Check for video elements in the tweet
    const videoSelectors = [
      'video',
      '[data-testid="videoPlayer"]',
      '[data-testid="videoComponent"]',
      '.css-1dbjc4n video',
      'div[role="progressbar"]', // Video loading indicator
      '[aria-label*="video"]',
      '[aria-label*="Video"]'
    ];

    return videoSelectors.some(selector => tweet.querySelector(selector));
  }

  addDownloadButton(tweet) {
    // Check if button already exists
    if (tweet.querySelector('.twitter-video-download-btn')) {
      return;
    }

    // Find the bookmark button to place our button next to it
    const bookmarkButton = this.findBookmarkButton(tweet);
    if (!bookmarkButton) {
      console.log('Bookmark button not found in tweet');
      return;
    }

    // Create download button
    const downloadBtn = this.createDownloadButton(tweet);

    // Insert button next to bookmark button
    const actionsBar = bookmarkButton.closest('[role="group"]') || bookmarkButton.parentElement;
    if (actionsBar) {
      // Insert after bookmark button
      bookmarkButton.parentElement.insertAdjacentElement('afterend', downloadBtn);
    }
  }

  findBookmarkButton(tweet) {
    // Multiple strategies to find bookmark button
    const selectors = [
      '[data-testid="bookmark"]',
      '[aria-label*="Bookmark"]',
      '[aria-label*="bookmark"]',
      '[aria-label*="Add"]',
      'div[role="button"][aria-label*="Bookmark"]'
    ];

    for (const selector of selectors) {
      const button = tweet.querySelector(selector);
      if (button) return button;
    }

    // Fallback: look for bookmark icon SVG
    const svgs = tweet.querySelectorAll('svg');
    for (const svg of svgs) {
      const path = svg.querySelector('path');
      if (path && path.getAttribute('d') && path.getAttribute('d').includes('M4 4.5C4 3.12')) {
        return svg.closest('[role="button"]');
      }
    }

    return null;
  }

  createDownloadButton(tweet) {
    const container = document.createElement('div');
    container.className = 'twitter-video-download-btn';
    container.innerHTML = `
      <div role="button" tabindex="0" class="css-1dbjc4n r-1777fci r-bt1l66 r-1ny4l3l r-bztko3 r-lrvibr" style="cursor: pointer;">
        <div class="css-1dbjc4n r-xoduu5">
          <div class="css-1dbjc4n r-1niwhzg r-17gur6a r-1yadl64 r-deolkf r-homxoj r-poiln3 r-7cikom r-1ny4l3l r-t60dpp r-fdjqy7">
            <svg viewBox="0 0 24 24" aria-hidden="true" class="r-4qtqp9 r-yyyyoo r-1xvli5t r-dnmrzs r-bnwqim r-1plcrui r-lrvibr r-1hdv0qi" style="width: 20px; height: 20px;">
              <g>
                <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.94-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z"/>
              </g>
            </svg>
            <span class="css-901oao css-16my406 r-poiln3 r-bcqeeo r-qvutc0">Download Video</span>
          </div>
        </div>
      </div>
    `;

    // Add click handler
    const button = container.querySelector('[role="button"]');
    button.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.downloadVideo(tweet);
    });

    // Add hover effects
    button.addEventListener('mouseenter', () => {
      button.style.backgroundColor = 'rgba(29, 155, 240, 0.1)';
    });

    button.addEventListener('mouseleave', () => {
      button.style.backgroundColor = 'transparent';
    });

    return container;
  }

  async downloadVideo(tweet) {
    try {
      console.log('Attempting to download video from tweet:', tweet);

      // Find video URL
      const videoUrl = await this.extractVideoUrl(tweet);
      if (!videoUrl) {
        this.showError('Could not find video URL');
        return;
      }

      // Generate filename
      const filename = this.generateFilename(tweet);

      // Download the video
      await this.initiateDownload(videoUrl, filename);

    } catch (error) {
      console.error('Error downloading video:', error);
      this.showError('Failed to download video: ' + error.message);
    }
  }

  async extractVideoUrl(tweet) {
    // Strategy 1: Try to find video element directly
    const videoElement = tweet.querySelector('video');
    if (videoElement && videoElement.src) {
      return videoElement.src;
    }

    // Strategy 2: Look for video URLs in cached network requests
    const tweetId = this.extractTweetId(tweet);
    if (tweetId && this.videoUrlCache.has(tweetId)) {
      return this.videoUrlCache.get(tweetId);
    }

    // Strategy 3: Try to extract from data attributes or background requests
    const videoContainer = tweet.querySelector('[data-testid="videoPlayer"], [data-testid="videoComponent"]');
    if (videoContainer) {
      // Look for data attributes that might contain video info
      const possibleUrls = this.extractUrlsFromAttributes(videoContainer);
      if (possibleUrls.length > 0) {
        return possibleUrls[0];
      }
    }

    // Strategy 4: Extract tweet URL and use it to fetch video info
    const tweetUrl = this.extractTweetUrl(tweet);
    if (tweetUrl) {
      return await this.fetchVideoUrlFromApi(tweetUrl);
    }

    return null;
  }

  extractTweetId(tweet) {
    // Try to extract tweet ID from various sources
    const link = tweet.querySelector('a[href*="/status/"]');
    if (link) {
      const match = link.href.match(/\/status\/(\d+)/);
      if (match) return match[1];
    }

    // Try from time element
    const timeElement = tweet.querySelector('time');
    if (timeElement && timeElement.parentElement && timeElement.parentElement.href) {
      const match = timeElement.parentElement.href.match(/\/status\/(\d+)/);
      if (match) return match[1];
    }

    return null;
  }

  extractTweetUrl(tweet) {
    const tweetId = this.extractTweetId(tweet);
    if (!tweetId) return null;

    const usernameElement = tweet.querySelector('[data-testid="User-Names"] a') ||
                           tweet.querySelector('a[role="link"][href*="/"]');

    if (usernameElement) {
      const match = usernameElement.href.match(/https?:\/\/(?:twitter\.com|x\.com)\/([^\/]+)/);
      if (match) {
        const username = match[1];
        return `https://x.com/${username}/status/${tweetId}`;
      }
    }

    return null;
  }

  extractUrlsFromAttributes(element) {
    const urls = [];
    const urlRegex = /https?:\/\/[^\s<>"{}|\\^`\[\]]+/g;

    // Check all attributes for URLs
    for (const attr of element.attributes) {
      const matches = attr.value.match(urlRegex);
      if (matches) {
        urls.push(...matches.filter(url =>
          url.includes('video.twimg.com') ||
          url.includes('pbs.twimg.com') ||
          url.includes('.mp4') ||
          url.includes('.m3u8')
        ));
      }
    }

    return urls;
  }

  async fetchVideoUrlFromApi(tweetUrl) {
    // This would require a backend service or use an existing API
    // For now, return null and we'll handle it differently
    console.log('Would fetch video URL for:', tweetUrl);
    return null;
  }

  generateFilename(tweet) {
    const tweetId = this.extractTweetId(tweet);
    const username = this.extractUsername(tweet);
    const timestamp = new Date().toISOString().slice(0, 10);

    return `twitter_video_${username || 'unknown'}_${tweetId || timestamp}.mp4`;
  }

  extractUsername(tweet) {
    const usernameElement = tweet.querySelector('[data-testid="User-Names"] [href*="/"]');
    if (usernameElement) {
      const match = usernameElement.href.match(/https?:\/\/(?:twitter\.com|x\.com)\/([^\/]+)/);
      if (match) return match[1];
    }
    return null;
  }

  async initiateDownload(url, filename) {
    // Send message to background script to handle download
    chrome.runtime.sendMessage({
      action: 'download',
      url: url,
      filename: filename
    });
  }

  interceptNetworkRequests() {
    // Override fetch to catch video URLs
    const originalFetch = window.fetch;
    window.fetch = async (...args) => {
      const response = await originalFetch(...args);

      try {
        const url = args[0];
        if (typeof url === 'string' && (
          url.includes('video.twimg.com') ||
          url.includes('pbs.twimg.com') ||
          url.includes('.mp4') ||
          url.includes('.m3u8')
        )) {
          console.log('Intercepted video URL:', url);
          // Store URL for later use
          this.videoUrlCache.set(Date.now().toString(), url);
        }
      } catch (e) {
        // Ignore errors in interception
      }

      return response;
    };
  }

  showError(message) {
    // Simple error notification
    const errorDiv = document.createElement('div');
    errorDiv.style.cssText = `
      position: fixed;
      top: 20px;
      right: 20px;
      background: #ff4444;
      color: white;
      padding: 12px 16px;
      border-radius: 8px;
      z-index: 10000;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-size: 14px;
      box-shadow: 0 4px 12px rgba(0,0,0,0.3);
    `;
    errorDiv.textContent = message;
    document.body.appendChild(errorDiv);

    setTimeout(() => {
      errorDiv.remove();
    }, 5000);
  }
}

// Initialize the downloader when the page loads
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    new TwitterVideoDownloader();
  });
} else {
  new TwitterVideoDownloader();
}
