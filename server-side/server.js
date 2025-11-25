const express = require('express');
const http = require('http');
const socketIO = require('socket.io');
const cors = require('cors');

const app = express();
const server = http.createServer(app);
const io = socketIO(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  },
  pingTimeout: 60000,
  pingInterval: 25000
});

app.use(cors());
app.use(express.json());

const AVAILABLE_ACTIONS = [
  {
    type: 'SHOW_ALERT',
    description: 'Exibir alerta',
    payload: {
      title: 'Notificação do Servidor',
      message: 'Esta é uma mensagem do servidor!'
    }
  },
  {
    type: 'SYNC_DATA',
    description: 'Realizando sync',
    payload: {}
  },
];

const clients = new Map();

function getRandomAction() {
  const index = Math.floor(Math.random() * AVAILABLE_ACTIONS.length);
  const action = AVAILABLE_ACTIONS[index];
  
  return {
    id: Date.now() + Math.random(),
    type: action.type,
    description: action.description,
    payload: { ...action.payload },
    timestamp: new Date().toISOString(),
    executed: false
  };
}

function logWithTimestamp(message, data = '') {
  const timestamp = new Date().toISOString();
  console.log(`[${timestamp}] ${message}`, data);
}

io.on('connection', (socket) => {
  const clientIp = socket.handshake.address;
  
  logWithTimestamp('Nova conexão');
  console.log('Socket ID:', socket.id);
  console.log('IP:', clientIp);
  console.log('Total clientes:', clients.size + 1);
  
  const clientData = {
    socketId: socket.id,
    ip: clientIp,
    connectedAt: new Date().toISOString(),
    lastPing: new Date().toISOString(),
    actionsReceived: 0,
    actionsExecuted: 0,
    isOnline: true
  };
  
  clients.set(socket.id, clientData);
  
  socket.emit('connected', {
    socket_id: socket.id,
    message: 'Conectado com sucesso!',
    timestamp: new Date().toISOString()
  });
  
  socket.on('ping', () => {
    clientData.lastPing = new Date().toISOString();
    
    logWithTimestamp(`Ping recebido de ${socket.id}`);
  });
  
  socket.on('action_executed', (data) => {
    clientData.actionsExecuted++;
    
    logWithTimestamp(`Ação executada confirmada`, {
      client: socket.id,
      action_id: data.action_id,
      action_type: data.action_type,
      success: data.success
    });
  });
  
  socket.on('client_status', (data) => {
    logWithTimestamp(`Status do cliente ${socket.id}:`, data);
  });
  
  socket.on('disconnect', (reason) => {
    logWithTimestamp('Desconexão');
    console.log('Socket ID:', socket.id);
    console.log('Razão:', reason);
    console.log('Duração da conexão:', Math.round((Date.now() - new Date(clientData.connectedAt)) / 1000), 'segundos');
    
    clients.delete(socket.id);
  });
  
  socket.on('error', (error) => {
    logWithTimestamp(`Erro no socket ${socket.id}:`, error.message);
  });
  
  const actionInterval = setInterval(() => {
    if (socket.connected) {
      const action = getRandomAction();
      clientData.actionsReceived++;
      
      logWithTimestamp(`Enviando ação para ${socket.id}`);
      console.log('Tipo:', action.type);
      console.log('Descrição:', action.description);
      
      socket.emit('server_action', action);
    } else {
      clearInterval(actionInterval);
    }
  }, 15000);

  clientData.actionInterval = actionInterval;

  socket.on('disconnect', () => {
    if (clientData.actionInterval) {
      clearInterval(clientData.actionInterval);
    }
  });
});

setInterval(() => {
  const now = Date.now();
  const timeout = 45000;
  
  logWithTimestamp(`Verificando clients online (${clients.size} conectados)`);
  
  clients.forEach((client, socketId) => {
    const lastPingTime = new Date(client.lastPing).getTime();
    const timeSinceLastPing = now - lastPingTime;
    
    if (timeSinceLastPing > timeout) {
      logWithTimestamp(`Client ${socketId} sem resposta há ${Math.round(timeSinceLastPing/1000)}s`);
      client.isOnline = false;
    } else {
      client.isOnline = true;
    }
    
    const socket = io.sockets.sockets.get(socketId);
    if (socket && socket.connected) {
      socket.emit('server_ping', {
        timestamp: new Date().toISOString(),
        message: 'Verificação de conexão'
      });
    }
  });
}, 30000);

const PORT = 8089;

server.listen(PORT, () => {
  console.log(`Iniciando servidor na porta ${PORT}`);
  console.log('\nAguardando conexões...\n');
});