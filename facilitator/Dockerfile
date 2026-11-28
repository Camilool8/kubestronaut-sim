FROM node:26-alpine AS ui-build
WORKDIR /src/ui
COPY ui/package.json ui/package-lock.json ./
RUN npm ci
COPY ui/ ./
COPY deploy/helm/kubestronaut-sim/Chart.yaml /src/deploy/helm/kubestronaut-sim/Chart.yaml
RUN npm run build

FROM golang:1.27-alpine AS build
WORKDIR /src
COPY facilitator/go.mod ./
COPY facilitator/cmd ./cmd
COPY facilitator/internal ./internal
COPY --from=ui-build /src/ui/dist/. ./internal/web/dist/
RUN CGO_ENABLED=0 go build -o /facilitator ./cmd/facilitator

FROM alpine:3.24
RUN apk add --no-cache yq-go openssh-client
COPY --from=build /facilitator /facilitator
COPY facilitator/entrypoint.sh /entrypoint.sh
RUN sed -i 's/\r$//' /entrypoint.sh && chmod +x /entrypoint.sh
EXPOSE 8080
ENTRYPOINT ["/entrypoint.sh"]
