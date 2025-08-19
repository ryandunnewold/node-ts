import CoinbasePro from 'coinbase-pro';
import { format, subDays, addMinutes } from 'date-fns';

export interface CandleData {
  time: Date;
  low: number;
  high: number;
  open: number;
  close: number;
  volume: number;
}

export interface Product {
  id: string;
  base_currency: string;
  quote_currency: string;
  status: string;
  trading_disabled: boolean;
}

export class CoinbaseClient {
  private client: CoinbasePro.AuthenticatedClient | CoinbasePro.PublicClient;

  constructor() {
    const apiKey = process.env.COINBASE_API_KEY;
    const apiSecret = process.env.COINBASE_API_SECRET;
    const passphrase = process.env.COINBASE_PASSPHRASE;

    if (apiKey && apiSecret && passphrase) {
      this.client = new CoinbasePro.AuthenticatedClient(
        apiKey,
        apiSecret,
        passphrase,
        'https://api.exchange.coinbase.com'
      );
    } else {
      this.client = new CoinbasePro.PublicClient('https://api.exchange.coinbase.com');
    }
  }

  async getProducts(): Promise<Product[]> {
    try {
      const products = await this.client.getProducts();
      return products.filter((p: Product) => 
        p.quote_currency === 'USD' && 
        !p.trading_disabled && 
        p.status === 'online'
      );
    } catch (error) {
      console.error('Error fetching products:', error);
      throw error;
    }
  }

  async getHistoricRates(
    productId: string,
    start: Date,
    end: Date,
    granularity: number = 60
  ): Promise<CandleData[]> {
    try {
      const params = {
        start: start.toISOString(),
        end: end.toISOString(),
        granularity: granularity
      };

      const rates = await this.client.getProductHistoricRates(productId, params);
      
      return rates.map((rate: any) => ({
        time: new Date(rate[0] * 1000),
        low: parseFloat(rate[1]),
        high: parseFloat(rate[2]),
        open: parseFloat(rate[3]),
        close: parseFloat(rate[4]),
        volume: parseFloat(rate[5])
      })).sort((a, b) => a.time.getTime() - b.time.getTime());
    } catch (error) {
      console.error(`Error fetching historic rates for ${productId}:`, error);
      throw error;
    }
  }

  async getLatestCandle(productId: string): Promise<CandleData | null> {
    try {
      const end = new Date();
      const start = subDays(end, 1);
      
      const candles = await this.getHistoricRates(productId, start, end, 60);
      return candles.length > 0 ? candles[candles.length - 1] : null;
    } catch (error) {
      console.error(`Error fetching latest candle for ${productId}:`, error);
      return null;
    }
  }

  async getBatchHistoricRates(
    productId: string,
    startDate: Date,
    endDate: Date,
    granularity: number = 60,
    batchSize: number = 300
  ): Promise<CandleData[]> {
    const allCandles: CandleData[] = [];
    let currentStart = new Date(startDate);
    const finalEnd = new Date(endDate);

    while (currentStart < finalEnd) {
      const currentEnd = addMinutes(currentStart, batchSize);
      const batchEnd = currentEnd > finalEnd ? finalEnd : currentEnd;

      try {
        const candles = await this.getHistoricRates(productId, currentStart, batchEnd, granularity);
        allCandles.push(...candles);
        
        console.log(`Fetched ${candles.length} candles for ${productId} from ${currentStart.toISOString()} to ${batchEnd.toISOString()}`);
        
        await this.delay(100);
        
        currentStart = addMinutes(currentEnd, 1);
      } catch (error) {
        console.error(`Error in batch for ${productId} from ${currentStart} to ${batchEnd}:`, error);
        await this.delay(5000);
        continue;
      }
    }

    const uniqueCandles = this.removeDuplicateCandles(allCandles);
    return uniqueCandles.sort((a, b) => a.time.getTime() - b.time.getTime());
  }

  private removeDuplicateCandles(candles: CandleData[]): CandleData[] {
    const seen = new Set<string>();
    return candles.filter(candle => {
      const key = candle.time.getTime().toString();
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}