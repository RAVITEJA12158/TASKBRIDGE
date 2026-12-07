import { io } from "socket.io-client";
import { getToken } from "./api";

export const connect = () => io({ auth: { token: getToken() } });
