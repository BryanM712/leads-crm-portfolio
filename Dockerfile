FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
# npm ci instala exactamente lo del package-lock. Con npm install, un rango ^
# puede traer una version publicada despues del ultimo build, que nadie revisa.
RUN npm ci --omit=dev
COPY . .
# El contenedor corria como root: cualquier fallo en la app se ejecutaba con
# todos los permisos dentro del contenedor. La imagen de node ya trae el
# usuario 'node' sin privilegios.
RUN chown -R node:node /app
USER node
EXPOSE 3000
# Se arranca node directamente, no "npm start". Con npm de por medio la senal
# SIGTERM del despliegue no llegaba limpia al proceso: npm la traducia a codigo
# de salida 1, y cada actualizacion dejaba un contenedor marcado "Exited (1)"
# que parecia una caida sin serlo. Con node como PID 1 la senal llega directa,
# y server.js la maneja para cerrar ordenadamente.
CMD ["node", "server.js"]
