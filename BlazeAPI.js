const fetch = require('node-fetch');

class BlazeAPI {
  constructor(config) {
    this.config = config;
    this.baseUrl = 'https://blaze.stream/bapi';
  }

  getHeaders() {
    const { authToken, visitorId } = this.config;
    return {
      'Accept': '*/*',
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${authToken}`,
      'Cookie': `visitorId=${visitorId}; token=${authToken}`,
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
      'Visitor-Id': visitorId,
    };
  }

  async getChannelInfo(channelId) {
    try {
      const response = await fetch(`${this.baseUrl}/channels/${channelId}`, {
        method: 'GET',
        headers: this.getHeaders(),
      });

      if (response.ok) {
        const result = await response.json();
        if (result.success && result.data) {
          return result.data;
        }
        return result;
      } else {
        console.error(`Failed to fetch channel info (${response.status})`);
        return null;
      }
    } catch (error) {
      console.error('Error fetching channel info:', error.message);
      return null;
    }
  }

  async isFollowingChannel(channelId) {
    try {
      const response = await fetch(`${this.baseUrl}/channels/${channelId}/info`, {
        method: 'GET',
        headers: this.getHeaders(),
      });

      if (response.ok) {
        const result = await response.json();
        if (result.success && result.data) {
          return result.data.isFollower === true;
        }
        return false;
      }
      return false;
    } catch (error) {
      console.error('Error checking follow status:', error.message);
      return false;
    }
  }

  async followChannel(channelId) {
    try {
      const headers = this.getHeaders();
      headers['Content-Length'] = '0';

      const response = await fetch(`${this.baseUrl}/channels/${channelId}/follow`, {
        method: 'POST',
        headers,
      });

      if (response.ok) {
        await response.json();
        console.log(`Followed channel ${channelId.substring(0, 8)}...`);
        return true;
      } else {
        const errorText = await response.text();
        console.log(`Follow attempt failed (${response.status}):`, errorText.substring(0, 100));
        return false;
      }
    } catch (error) {
      console.error('Error following channel:', error.message);
      return false;
    }
  }
}

module.exports = BlazeAPI;
