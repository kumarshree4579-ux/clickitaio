import { Response } from 'express';

export interface SSEClient {
  id: string;
  res: Response;
  userId: string;
  role: string;
}

class SSEService {
  private clients: SSEClient[] = [];

  public addClient(userId: string, role: string, res: Response) {
    const id = Date.now().toString() + Math.random().toString();
    const client: SSEClient = { id, res, userId, role };
    this.clients.push(client);

    res.on('close', () => {
      this.clients = this.clients.filter(c => c.id !== id);
    });
  }

  private write(client: SSEClient, payload: string) {
    try {
      client.res.write(payload);
    } catch {
      this.clients = this.clients.filter(c => c.id !== client.id);
    }
  }

  public broadcastToAdmins(event: string, data: any) {
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    this.clients.forEach(c => {
      if (c.role === 'super_admin' || c.role === 'order_manager') this.write(c, payload);
    });
  }

  public broadcastToCustomer(customerId: string, event: string, data: any) {
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    this.clients.forEach(c => {
      if (c.userId === customerId) this.write(c, payload);
    });
  }

  public broadcastToAll(event: string, data: any) {
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    this.clients.forEach(c => this.write(c, payload));
  }
}

export const sse = new SSEService();
