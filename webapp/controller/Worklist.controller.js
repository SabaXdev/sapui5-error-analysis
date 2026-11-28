sap.ui.define([
    "project1/controller/BaseController",
    "sap/ui/model/json/JSONModel",
    "sap/ui/model/Filter",
    "sap/ui/model/FilterOperator",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    "project1/model/formatter"
],
    /**
     * @param {typeof sap.ui.core.mvc.Controller} Controller
     */
    function (BaseController, JSONModel, Filter, FilterOperator, MessageToast, MessageBox, formatter) {
        "use strict";

        return BaseController.extend("project1.controller.Worklist", {

            formatter: formatter,

            onInit: function () {
                let oViewModel,
                    iOriginalBusyDelay,
                    oTable = this.byId("table");

                // Put down worklist table's original value for busy indicator delay,
                // so it can be restored later on. Busy handling on the table is
                // taken care of by the table itself.
                iOriginalBusyDelay = oTable.getBusyIndicatorDelay();
                this._oTable = oTable;

                // keeps the search state
                this._aTableSearchState = [];

                // Model used to manipulate control states
                oViewModel = new JSONModel({
                    worklistTableTitle: this.getResourceBundle().getText("worklistTableTitle"),
                    shareOnJamTitle: this.getResourceBundle().getText("worklistTitle"),
                    shareSendEmailSubject: this.getResourceBundle().getText("shareSendEmailWorklistSubject"),
                    shareSendEmailMessage: this.getResourceBundle().getText("shareSendEmailWorklistMessage", [location.href]),
                    tableNoDataText: this.getResourceBundle().getText("tableNoDataText"),
                    tableBusyDelay: 0,
                    inStocks: 0,
                    shortage: 0,
                    outOfStocks: 0,
                    countAll: 0,
                    hasSelectedItems: false
                });
                this.setModel(oViewModel, "worklistView");

                // Create an object of filters
                this._mFilters = {
                    "inStock": [new Filter("UnitsInStock", FilterOperator.GT, 10)],
                    "outOfStock": [new Filter("UnitsInStock", FilterOperator.LE, 0)],
                    "shortage": [new Filter("UnitsInStock", FilterOperator.BT, 1, 10)],
                    "all": []
                };

                // Make sure, busy indication is showing immediately so there is no
                // break after the busy indication for loading the view's meta data is
                // ended
                oTable.attachEventOnce("updateFinished", function () {
                    // Restore original busy indicator delay for worklist's table
                    oViewModel.setProperty("/tableBusyDelay", iOriginalBusyDelay);
                });
            },

            /* =========================================================== */
            /* event handlers                                              */
            /* =========================================================== */

            /**
             * Triggered by the table's 'updateFinished' event: after new table
             * data is available, this handler method updates the table counter.
             * @param {sap.ui.base.Event} oEvent the update finished event
             * @public
             */
            onUpdateFinished: function (oEvent) {
                let sTitle,
                    oTable = oEvent.getSource(),
                    oViewModel = this.getModel("worklistView"),
                    oModel = this.getModel(),
                    iTotalItems = oEvent.getParameter("total");

                if (iTotalItems && oTable.getBinding("items").isLengthFinal()) {
                    sTitle = this.getResourceBundle().getText("worklistTableTitleCount", [iTotalItems]);
                    Promise.all([
                        { path: "/countAll" },
                        { path: "/inStocks", filters: this._mFilters.inStock },
                        { path: "/outOfStocks", filters: this._mFilters.outOfStock },
                        { path: "/shortage", filters: this._mFilters.shortage }
                    ].map(function (oCfg) {
                        return new Promise(function (resolve) {
                            oModel.read("/Products/$count", {
                                filters: oCfg.filters,
                                success: function (oData) {
                                    oViewModel.setProperty(oCfg.path, parseInt(oData, 10) || 0);
                                    resolve();
                                },
                                error: function () {
                                    resolve();
                                }
                            });
                        });
                    }));
                } else {
                    sTitle = this.getResourceBundle().getText("worklistTableTitle");
                }
                oViewModel.setProperty("/worklistTableTitle", sTitle);
                this._updateSelectionState();
            },

            /**
             * Updates the hasSelectedItems flag when table selection changes.
             * @public
             */
            onSelectionChange: function () {
                this._updateSelectionState();
            },

            /**
             * @private
             */
            _updateSelectionState: function () {
                let oViewModel = this.getModel("worklistView"),
                    aSelectedItems = this._oTable.getSelectedItems();
                oViewModel.setProperty("/hasSelectedItems", aSelectedItems.length > 0);
            },

            onSearch: function (oEvent) {
                if (oEvent.getParameters().refreshButtonPressed) {
                    this.onRefresh();
                } else {
                    let aTableSearchState = [];
                    let sQuery = oEvent.getParameter("query");

                    if (sQuery && sQuery.length > 0) {
                        aTableSearchState = [
                            new Filter({
                                path: "ProductName",
                                operator: FilterOperator.Contains,
                                value1: sQuery,
                                caseSensitive: false
                            })
                        ];
                    }
                    this._applySearch(aTableSearchState);
                }
            },

            /**
             * Event handler for refresh event. Keeps filter, sort
             * and group settings and refreshes the list binding.
             * @public
             */
            onRefresh: function () {
                let oTable = this.byId("table");
                oTable.getBinding("items").refresh();
            },

            /**
             * Internal helper method to apply both filter and search state together on the list binding
             * @param {sap.ui.model.Filter[]} aTableSearchState An array of filters for the search
             * @private
             */
            _applySearch: function (aTableSearchState) {
                let oTable = this.byId("table"),
                    oViewModel = this.getModel("worklistView");
                oTable.getBinding("items").filter(aTableSearchState, "Application");
                if (aTableSearchState.length !== 0) {
                    oViewModel.setProperty("/tableNoDataText", this.getResourceBundle().getText("worklistNoDataWithSearchText"));
                }
            },

            /**
             * Displays an error message dialog. The displayed dialog is content density aware.
             * @param {string} sMsg The error message to be displayed
             * @private
             */
            _showErrorMessage: function (sMsg) {
                MessageBox.error(sMsg, {
                    styleClass: this.getOwnerComponent().getContentDensityClass()
                });
            },

            /**
             * Event handler when a filter tab gets pressed
             * @param {sap.ui.base.Event} oEvent the filter tab event
             * @public
             */
            onQuickFilter: function (oEvent) {
                let oBinding = this._oTable.getBinding("items"),
                    sKey = oEvent.getParameter("selectedKey");
                oBinding.filter(this._mFilters[sKey]);
            },

            /**
             * Error and success handler for the unlist action.
             * @private
             */
            _handleUnlistActionResult: function (sProductId, bSuccess, iRequestNumber, iTotalRequests) {
                if (iRequestNumber === iTotalRequests) {
                    MessageToast.show(this.getModel("i18n").getResourceBundle().getText("StockRemovedSuccessMsg", [iTotalRequests]));
                }
            },

            /**
             * Error and success handler for the reorder action.
             * @private
             */
            _handleReorderActionResult: function (sProductId, bSuccess, iRequestNumber, iTotalRequests) {
                if (iRequestNumber === iTotalRequests) {
                    MessageToast.show(this.getModel("i18n").getResourceBundle().getText("StockUpdatedSuccessMsg", [iTotalRequests]));
                }
            },

            /**
             * Event handler for the unlist button. Will delete the
             * product from the (local) model.
             * @public
             */
            onUnlistObjects: function () {
                let aSelectedProducts, i, sPath, oContext, oProductId;

                aSelectedProducts = this._oTable.getSelectedItems();
                if (aSelectedProducts.length > 0) {
                    for (i = 0; i < aSelectedProducts.length; i++) {
                        oContext = aSelectedProducts[i].getBindingContext();
                        oProductId = oContext.getProperty("ProductID");
                        sPath = oContext.getPath();
                        this.getModel().remove(sPath, {
                            success: this._handleUnlistActionResult.bind(this, oProductId, true, i + 1, aSelectedProducts.length),
                            error: this._handleUnlistActionResult.bind(this, oProductId, false, i + 1, aSelectedProducts.length)
                        });
                    }
                    this._oTable.removeSelections(true);
                    this._updateSelectionState();
                } else {
                    this._showErrorMessage(this.getModel("i18n").getResourceBundle().getText("TableSelectProduct"));
                }
            },

            /**
             * Event handler for the reorder button. Adds 5 to UnitsInStock
             * for each selected product.
             * @public
             */
            onUpdateStockObjects: function () {
                let aSelectedProducts, i, sPath, oContext, oProductId, iCurrentStock, oModel;

                aSelectedProducts = this._oTable.getSelectedItems();
                oModel = this.getModel();

                if (aSelectedProducts.length > 0) {
                    for (i = 0; i < aSelectedProducts.length; i++) {
                        oContext = aSelectedProducts[i].getBindingContext();
                        oProductId = oContext.getProperty("ProductID");
                        sPath = oContext.getPath();
                        iCurrentStock = Number(oContext.getProperty("UnitsInStock")) || 0;

                        oModel.update(sPath, {
                            UnitsInStock: iCurrentStock + 5
                        }, {
                            success: this._handleReorderActionResult.bind(this, oProductId, true, i + 1, aSelectedProducts.length),
                            error: this._handleReorderActionResult.bind(this, oProductId, false, i + 1, aSelectedProducts.length)
                        });
                    }
                    this._oTable.removeSelections(true);
                    this._updateSelectionState();
                } else {
                    this._showErrorMessage(this.getModel("i18n").getResourceBundle().getText("TableSelectProduct"));
                }
            }
        });
    });