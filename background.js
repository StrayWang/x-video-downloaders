// Background script for Twitter Video Downloader

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'download') {
    handleVideoDownload(message.url, message.filename, sender)
      .then(() => {
        sendResponse({ success: true });
      })
      .catch((error) => {
        console.error('Download failed:', error);
        sendResponse({ success: false, error: error.message });
      });
    return true; // Keep the message channel open for async response
  }
});

async function handleVideoDownload(url, filename, sender = null) {
  try {
    console.log('Downloading video:', url, 'as', filename);

    // For m3u8 playlists, we need to handle them differently
    if (url.includes('.m3u8')) {
      await handleM3U8Download(url, filename);
    } else {
      // Direct MP4 download
      await chrome.downloads.download({
        url: url,
        filename: filename,
        saveAs: false
      });
    }
  } catch (error) {
    console.error('Download failed:', error);

    // Notify content script of failure if sender is available
    if (sender && sender.tab && sender.tab.id) {
      try {
        chrome.tabs.sendMessage(sender.tab.id, {
          action: 'downloadError',
          error: error.message
        });
      } catch (messageError) {
        console.error('Failed to send error message to content script:', messageError);
      }
    }
    
    throw error; // Re-throw to be handled by the caller
  }
}

async function handleM3U8Download(m3u8Url, filename) {
  try {
    // Fetch the m3u8 playlist
    const response = await fetch(m3u8Url);
    const playlistText = await response.text();

    // Parse the playlist to find the best quality video
    const videoUrl = parseM3U8Playlist(playlistText, m3u8Url);

    if (videoUrl) {
      await chrome.downloads.download({
        url: videoUrl,
        filename: filename.replace('.mp4', '_hls.mp4'),
        saveAs: false
      });
    } else {
      throw new Error('Could not parse m3u8 playlist');
    }
  } catch (error) {
    console.error('M3U8 download failed:', error);
    throw error;
  }
}

function parseM3U8Playlist(playlistText, baseUrl) {
  const lines = playlistText.split('\n');
  let bestQuality = null;
  let bestBandwidth = 0;

  // Look for the highest bandwidth stream
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();

    if (line.startsWith('#EXT-X-STREAM-INF:')) {
      const bandwidthMatch = line.match(/BANDWIDTH=(\d+)/);
      const bandwidth = bandwidthMatch ? parseInt(bandwidthMatch[1]) : 0;

      if (bandwidth > bestBandwidth && lines[i + 1]) {
        bestBandwidth = bandwidth;
        bestQuality = lines[i + 1].trim();
      }
    }
  }

  if (bestQuality) {
    // Convert relative URL to absolute
    if (bestQuality.startsWith('http')) {
      return bestQuality;
    } else {
      const base = baseUrl.substring(0, baseUrl.lastIndexOf('/') + 1);
      return base + bestQuality;
    }
  }

  return null;
}

// Handle extension installation
chrome.runtime.onInstalled.addListener(() => {
  console.log('Twitter Video Downloader extension installed');
  
  // Create context menu after installation
  chrome.contextMenus.create({
    id: 'downloadTwitterVideo',
    title: 'Download Twitter Video',
    contexts: ['page'],
    documentUrlPatterns: [
      'https://twitter.com/*',
      'https://x.com/*'
    ]
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'downloadTwitterVideo') {
    // Send message to content script to find and download video
    chrome.tabs.sendMessage(tab.id, {
      action: 'downloadFromContext'
    });
  }
});

// Permission management
chrome.permissions.onAdded.addListener((permissions) => {
  console.log('Permissions added:', permissions);
});

chrome.permissions.onRemoved.addListener((permissions) => {
  console.log('Permissions removed:', permissions);
});
