import {Room as ServerRoom} from '../apps/server/room.js';

// In-memory scenarios have no server.attach(). Model a connected participant
// explicitly. Disconnect tests can still clear the socket.
export class Room extends ServerRoom {
  add(name) {
    const student=super.add(name);
    student.socket={readyState:1,close(){this.readyState=3;}};
    return student;
  }
}
