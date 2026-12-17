ROOT := $(abspath ..)

.PHONY: build-AuthFunction build-CatalogFunction build-CartFunction build-OrderFunction build-NotificationFunction

define BUILD_SERVICE
	cd "$(ROOT)" && npm run build -w @shopflow/shared && npm run build -w @shopflow/$(1)
	rm -rf "$(ARTIFACTS_DIR)"
	mkdir -p "$(ARTIFACTS_DIR)"
	cp -R "$(ROOT)/services/$(2)/dist/." "$(ARTIFACTS_DIR)/"
	node "$(ROOT)/infra/scripts/stage-lambda.mjs" "$(2)" "$(ARTIFACTS_DIR)"
endef

build-AuthFunction:
	$(call BUILD_SERVICE,auth-service,auth-service)

build-CatalogFunction:
	$(call BUILD_SERVICE,catalog-service,catalog-service)

build-CartFunction:
	$(call BUILD_SERVICE,cart-service,cart-service)

build-OrderFunction:
	$(call BUILD_SERVICE,order-service,order-service)

build-NotificationFunction:
	$(call BUILD_SERVICE,notification-service,notification-service)