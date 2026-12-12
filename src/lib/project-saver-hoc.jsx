import bindAll from 'lodash.bindall';
import React from 'react';
import PropTypes from 'prop-types';
import {connect} from 'react-redux';
import VM from 'openblock-vm';

import collectMetadata from '../lib/collect-metadata';
import log from '../lib/log';
import storage from '../lib/storage';
import dataURItoBlob from '../lib/data-uri-to-blob';
import saveProjectToServer from '../lib/save-project-to-server';
import {attachPythonSnapshot} from '../lib/python-snapshot';

import {
    showAlertWithTimeout,
    showStandardAlert
} from '../reducers/alerts';
import {setAutoSaveTimeoutId} from '../reducers/timeout';
import {setProjectUnchanged} from '../reducers/project-changed';
import {
    LoadingStates,
    autoUpdateProject,
    createProject,
    doneCreatingProject,
    doneUpdatingProject,
    getIsAnyCreatingNewState,
    getIsCreatingCopy,
    getIsCreatingNew,
    getIsLoading,
    getIsManualUpdating,
    getIsRemixing,
    getIsShowingWithId,
    getIsShowingWithoutId,
    getIsUpdating,
    projectError
} from '../reducers/project-state';

/**
 * Higher Order Component to provide behavior for saving projects.
 * @param {React.Component} WrappedComponent the component to add project saving functionality to
 * @returns {React.Component} WrappedComponent with project saving functionality added
 *
 * <ProjectSaverHOC>
 *     <WrappedComponent />
 * </ProjectSaverHOC>
 */
/**
 * Whether changes to the shown project should be saved automatically.
 * The platform's editor.html turns autosave on through scratchConfig.autosave;
 * its login session carries no autosave field, so checking the session alone
 * meant autosave never ran. Read-only views (scratchConfig.canSave === false)
 * and the player never autosave.
 * @param {object} state - redux state.
 * @return {boolean} - true when autosave is on.
 */
const isSaveAllowed = state => {
    const user = state.session.session.user;
    if (user.autosave) return true;
    const config = typeof window === 'object' ? window.scratchConfig : null;
    return Boolean(config && config.canSave !== false && !config.isPlayerOnly && user.username);
};

const isAutosaveEnabled = state => {
    if (state.session.session.user.autosave) return true;
    const config = typeof window === 'object' ? window.scratchConfig : null;
    return Boolean(config && config.autosave && isSaveAllowed(state));
};

/**
 * Autosave interval set in the platform's admin settings (passed through
 * scratchConfig); undefined falls back to the component default.
 * @return {number|undefined} - interval in seconds.
 */
const configuredAutosaveInterval = () => {
    const config = typeof window === 'object' ? window.scratchConfig : null;
    const secs = config ? Number(config.autoSaveIntervalSecs) : NaN;
    return secs >= 10 && secs <= 600 ? secs : undefined; // eslint-disable-line no-undefined
};

const ProjectSaverHOC = function (WrappedComponent) {
    class ProjectSaverComponent extends React.Component {
        constructor (props) {
            super(props);
            bindAll(this, [
                'getProjectThumbnail',
                'handleAutoSaveTimeout',
                'handleVmProjectChanged',
                'leavePageConfirm',
                'saveIfChanged',
                'tryToAutoSave',
                'updateProjectId'
            ]);
            // 孩子每改一下加一；保存开始和结束时各看一眼，数变了说明保存途中又有改动
            this.changeCount = 0;
            // 等「新作品建好 / 没建成」的人（离开编辑器前的保存）
            this.creationWaiters = [];
        }
        componentWillMount () {
            this.props.vm.on('PROJECT_CHANGED', this.handleVmProjectChanged);
            if (typeof window === 'object') {
                // Note: it might be better to use a listener instead of assigning onbeforeunload;
                // but then it'd be hard to turn this listening off in our tests
                window.onbeforeunload = e => this.leavePageConfirm(e);
                // 平台页面里离开编辑器（返回课程、我的作品、浏览器后退）只是移除 iframe，
                // 不会触发 beforeunload，平台在离开前调用它把没存的改动先存好
                window.scratch = window.scratch || {};
                window.scratch.saveIfChanged = this.saveIfChanged;
            }

            // Allow the GUI consumer to pass in a function to receive a trigger
            // for triggering thumbnail or whole project saves.
            // These functions are called with null on unmount to prevent stale references.
            this.props.onSetProjectThumbnailer(this.getProjectThumbnail);
            this.props.onSetProjectSaver(this.tryToAutoSave);
        }
        componentDidUpdate (prevProps) {
            if (!this.props.isAnyCreatingNewState && prevProps.isAnyCreatingNewState) {
                this.reportTelemetryEvent('projectWasCreated');
            }
            if (!this.props.isLoading && prevProps.isLoading) {
                this.reportTelemetryEvent('projectDidLoad');
            }

            if (this.props.projectChanged && !prevProps.projectChanged) {
                this.scheduleAutoSave();
            }
            // 保存失败后作品仍是「有改动」，上面的条件不会再触发：隔一个间隔自动再试，网络断一下、
            // 电脑睡眠后会话刚过期都能自己恢复（存成功后「作品未能保存」提示会自动消失）。
            // 保存 / 新建成功、但途中孩子又改了东西时也一样：作品仍是「有改动」，要再排一次
            const finishedSaving = (prevProps.isUpdating && !this.props.isUpdating) ||
                (prevProps.isCreatingNew && !this.props.isCreatingNew);
            if (finishedSaving && this.props.projectChanged) {
                this.scheduleAutoSave();
            }
            if (this.props.isUpdating && !prevProps.isUpdating) {
                this.updateProjectToStorage();
            }
            if (this.props.isCreatingNew && !prevProps.isCreatingNew) {
                this.createNewProjectToStorage();
            }
            if (this.props.isCreatingCopy && !prevProps.isCreatingCopy) {
                this.createCopyToStorage();
            }
            if (this.props.isRemixing && !prevProps.isRemixing) {
                this.props.onRemixing(true);
                this.createRemixToStorage();
            } else if (!this.props.isRemixing && prevProps.isRemixing) {
                this.props.onRemixing(false);
            }

            // see if we should "create" the current project on the server
            //
            // don't try to create or save immediately after trying to create
            if (prevProps.isCreatingNew) return;
            // 新作品等孩子真的改动过（projectChanged）才在服务器上创建：上游一打开就创建，
            // 孩子什么都没做就退出也会留下一个空白的「我的作品」
            if (this.shouldCreateOnServer(this.props) && !this.shouldCreateOnServer(prevProps)) {
                this.props.onCreateProject();
            }

            // see if we should save/update the current project on the server
            //
            // don't try to save immediately after trying to save
            if (prevProps.isUpdating) return;
            // if we're newly able to save this project, save it!
            const becameAbleToSave = this.props.canSave && !prevProps.canSave;
            const becameShared = this.props.isShared && !prevProps.isShared;
            if (this.props.isShowingSaveable && (becameAbleToSave || becameShared)) {
                this.props.onAutoUpdateProject();
            }
        }
        componentWillUnmount () {
            this.props.vm.removeListener('PROJECT_CHANGED', this.handleVmProjectChanged);
            this.clearAutoSaveTimeout();
            // Cant unset the beforeunload because it might no longer belong to this component
            // i.e. if another of this component has been mounted before this one gets unmounted
            // which happens when going from project to editor view.
            // window.onbeforeunload = undefined; // eslint-disable-line no-undefined
            // Remove project thumbnailer function since the components are unmounting
            this.props.onSetProjectThumbnailer(null);
            this.props.onSetProjectSaver(null);
            if (typeof window === 'object' && window.scratch && window.scratch.saveIfChanged === this.saveIfChanged) {
                delete window.scratch.saveIfChanged;
            }
        }
        handleVmProjectChanged () {
            // 和 vm-listener-hoc 同一个口径：全屏、只看不改时舞台上的拖动不算改动
            if (this.props.shouldCountProjectChanges) this.changeCount += 1;
        }
        leavePageConfirm (e) {
            if (this.props.projectChanged) {
                // both methods of returning a value may be necessary for browser compatibility
                (e || window.event).returnValue = true;
                return true;
            }
            return; // Returning undefined prevents the prompt from coming up
        }
        clearAutoSaveTimeout () {
            if (this.props.autoSaveTimeoutId !== null) {
                clearTimeout(this.props.autoSaveTimeoutId);
                this.props.setAutoSaveTimeoutId(null);
            }
        }
        scheduleAutoSave () {
            if (this.props.isShowingSaveable && this.props.autoSaveTimeoutId === null) {
                const timeoutId = setTimeout(this.handleAutoSaveTimeout,
                    this.props.autoSaveIntervalSecs * 1000);
                this.props.setAutoSaveTimeoutId(timeoutId);
            }
        }
        handleAutoSaveTimeout () {
            // 定时器已触发，记下的 id 作废：这次没存（正在保存、状态不对、没改动）时，之后的改动还能再排上
            this.props.setAutoSaveTimeoutId(null);
            this.tryToAutoSave();
        }
        tryToAutoSave () {
            if (this.props.projectChanged && this.props.isShowingSaveable) {
                this.props.onAutoUpdateProject();
            }
        }
        /**
         * Save unsaved changes right away, after any save that is already in flight.
         * A new project is normally created by componentDidUpdate on its first change;
         * if that creation failed (offline, expired session) the project still has no id,
         * and it is created here - otherwise leaving the editor would silently drop it.
         * @return {Promise<boolean>} resolves true when everything is saved, false when there was
         * nothing to save; rejects when saving failed, or (err.code === 'changed-while-saving') when
         * the project is still being edited after two rounds and the latest edits are not saved.
         */
        saveIfChanged () {
            // 存上去的是开始保存那一刻的内容；存的途中又有改动就再存一遍，最多两遍
            const attempt = retriesLeft => {
                const pending = this.pendingStore || Promise.resolve();
                return pending.catch(() => null).then(() => {
                    if (!this.props.projectChanged) return false;
                    let saving = null;
                    if (this.props.isShowingSaveableOnLeave && this.props.reduxProjectId) {
                        saving = this.storeProject(this.props.reduxProjectId);
                    } else if (this.shouldCreateOnServer(this.props)) {
                        saving = this.createProjectNow();
                    }
                    if (!saving) return false;
                    return saving.then(() => {
                        if (this.props.projectChanged && retriesLeft > 0) {
                            return attempt(retriesLeft - 1).then(() => true);
                        }
                        return true;
                    });
                });
            };
            return attempt(1).then(saved => {
                if (saved && this.props.projectChanged) {
                    // 存了两遍孩子还在改，最后这点改动没存上：不能回「存好了」——平台会直接放行离开。
                    // 照实拒绝，让平台问孩子是留下来还是就这样离开
                    this.scheduleAutoSave();
                    const err = new Error('project changed again while it was being saved');
                    err.code = 'changed-while-saving';
                    throw err;
                }
                return saved;
            }, err => {
                // 留在编辑器里时自动保存接着试（storeProject 开头清掉了定时器）
                this.scheduleAutoSave();
                throw err;
            });
        }
        /**
         * Create the shown project on the server now, through the same path the first
         * change takes (CREATING_NEW -> createNewProjectToStorage).
         * @return {Promise} resolves once the project has an id; rejects when creating failed.
         */
        createProjectNow () {
            return new Promise((resolve, reject) => {
                this.creationWaiters.push({resolve, reject});
                this.props.onCreateProject();
                // 状态没有进「正在创建」（别处同时改了状态）就别让调用方干等
                setTimeout(() => {
                    if (!this.pendingStore && !this.props.isCreatingNew) {
                        this.settleCreation(false, new Error('project was not created'));
                    }
                }, 0);
            });
        }
        settleCreation (created, err) {
            const waiters = this.creationWaiters;
            this.creationWaiters = [];
            waiters.forEach(waiter => (created ? waiter.resolve() : waiter.reject(err)));
        }
        isShowingCreatable (props) {
            return props.canCreateNew && props.isShowingWithoutId;
        }
        shouldCreateOnServer (props) {
            return this.isShowingCreatable(props) && props.projectChanged;
        }
        updateProjectToStorage () {
            this.props.onShowSavingAlert();
            return this.storeProject(this.props.reduxProjectId)
                .then(() => {
                    // there's an http response object available here, but we don't need to examine
                    // it, because there are no values contained in it that we care about
                    this.props.onUpdatedProject(this.props.loadingState);
                    this.props.onShowSaveSuccessAlert();
                })
                .catch(err => {
                    // Always show the savingError alert because it gives the
                    // user the chance to download or retry the save manually.
                    this.props.onShowAlert('savingError');
                    this.props.onProjectError(err);
                });
        }
        createNewProjectToStorage () {
            // 作品等第一次改动才创建，孩子可能已经先改了名字
            const title = this.props.reduxProjectTitle;
            return this.storeProject(null, title ? {title} : {})
                .then(response => {
                    this.props.onCreatedProject(response.id.toString(), this.props.loadingState);
                    this.updateProjectId(response.id.toString());
                    this.settleCreation(true);
                })
                .catch(err => {
                    this.props.onShowAlert('creatingError');
                    this.props.onProjectError(err);
                    this.settleCreation(false, err);
                });
        }
        createCopyToStorage () {
            this.props.onShowCreatingCopyAlert();
            return this.storeProject(null, {
                originalId: this.props.reduxProjectId,
                isCopy: 1,
                title: this.props.reduxProjectTitle
            })
                .then(response => {
                    this.props.onCreatedProject(response.id.toString(), this.props.loadingState);
                    this.props.onShowCopySuccessAlert();
                })
                .catch(err => {
                    this.props.onShowAlert('creatingError');
                    this.props.onProjectError(err);
                });
        }
        createRemixToStorage () {
            this.props.onShowCreatingRemixAlert();
            return this.storeProject(null, {
                originalId: this.props.reduxProjectId,
                isRemix: 1,
                title: this.props.reduxProjectTitle
            })
                .then(response => {
                    this.props.onCreatedProject(response.id.toString(), this.props.loadingState);
                    this.props.onShowRemixSuccessAlert();
                })
                .catch(err => {
                    this.props.onShowAlert('creatingError');
                    this.props.onProjectError(err);
                });
        }
        /**
         * storeProject:
         * @param  {number|string|undefined} projectId - defined value will PUT/update; undefined/null will POST/create
         * @return {Promise} - resolves with json object containing project's existing or new id
         * @param {?object} requestParams - object of params to add to request body
         */
        storeProject (projectId, requestParams) {
            requestParams = requestParams || {};
            this.clearAutoSaveTimeout();
            // Serialize VM state now before embarking on
            // the asynchronous journey of storing assets to
            // the server. This ensures that assets don't update
            // while in the process of saving a project (e.g. the
            // serialized project refers to a newer asset than what
            // we just finished saving).
            // Hardware projects additionally carry a Python code snapshot in
            // meta so the platform can show a blocks/code dual view (FUN-001C).
            const changeCountAtSnapshot = this.changeCount;
            const savedVMState = attachPythonSnapshot(this.props.vm.toJSON());
            const stored = Promise.all(this.props.vm.assets
                .filter(asset => !asset.clean)
                .map(
                    asset => storage.store(
                        asset.assetType,
                        asset.dataFormat,
                        asset.data,
                        asset.assetId
                    ).then(response => {
                        // Asset servers respond with {status: ok} for successful POSTs
                        if (response.status !== 'ok') {
                            // Errors include a `code` property, e.g. "Forbidden"
                            return Promise.reject(response.code);
                        }
                        asset.clean = true;
                    })
                )
            )
                .then(() => this.props.onUpdateProjectData(projectId, savedVMState, requestParams))
                .then(response => {
                    // 存上去的是上面取快照那一刻的内容（传素材、传作品要花时间）。这期间孩子又改了东西的话，
                    // 作品仍然是「有改动」——标成「没有改动」的话那些改动既不会自动保存，离开编辑器前也不会再存
                    if (this.changeCount === changeCountAtSnapshot) {
                        this.props.onSetProjectUnchanged();
                    }
                    const id = response.id.toString();
                    if (id) {
                        this.storeProjectThumbnail(id);
                    }
                    this.reportTelemetryEvent('projectDidSave');
                    return response;
                })
                .catch(err => {
                    log.error(err);
                    throw err; // pass the error up the chain
                });
            this.pendingStore = stored;
            const clearPending = () => {
                if (this.pendingStore === stored) this.pendingStore = null;
            };
            stored.then(clearPending, clearPending);
            return stored;
        }

        /**
         * Store a snapshot of the project once it has been saved/created.
         * Needs to happen _after_ save because the project must have an ID.
         * @param {!string} projectId - id of the project, must be defined.
         */
        storeProjectThumbnail (projectId) {
            try {
                this.getProjectThumbnail(dataURI => {
                    if (this.props.onUpdateProjectThumbnail) {
                        this.props.onUpdateProjectThumbnail(projectId, dataURItoBlob(dataURI));
                    }
                });
            } catch (e) {
                log.error('Project thumbnail save error', e);
                // This is intentionally fire/forget because a failure
                // to save the thumbnail is not vitally important to the user.
            }
        }

        getProjectThumbnail (callback) {
            this.props.vm.postIOData('video', {forceTransparentPreview: true});
            this.props.vm.renderer.requestSnapshot(dataURI => {
                this.props.vm.postIOData('video', {forceTransparentPreview: false});
                callback(dataURI);
            });
            this.props.vm.renderer.draw();
        }

        /**
         * Report a telemetry event.
         * @param {string} event - one of `projectWasCreated`, `projectDidLoad`, `projectDidSave`, `projectWasUploaded`
         */
        // TODO make a telemetry HOC and move this stuff there
        reportTelemetryEvent (event) {
            try {
                if (this.props.onProjectTelemetryEvent) {
                    const metadata = collectMetadata(this.props.vm, this.props.reduxProjectTitle, this.props.locale);
                    this.props.onProjectTelemetryEvent(event, metadata);
                }
            } catch (e) {
                log.error('Telemetry error', event, e);
                // This is intentionally fire/forget because a failure
                // to report telemetry should not block saving
            }
        }

        updateProjectId (id) {
            if (window.scratchConfig && window.scratchConfig.handleProjectIdChange) {
                window.scratchConfig.handleProjectIdChange(id);
            }
        }

        render () {
            const {
                /* eslint-disable no-unused-vars */
                autoSaveTimeoutId,
                autoSaveIntervalSecs,
                isCreatingCopy,
                isCreatingNew,
                projectChanged,
                isAnyCreatingNewState,
                isLoading,
                isManualUpdating,
                isRemixing,
                isShowingSaveable,
                isShowingWithId,
                isShowingWithoutId,
                isUpdating,
                loadingState,
                onAutoUpdateProject,
                onCreatedProject,
                onCreateProject,
                onProjectError,
                onRemixing,
                onSetProjectUnchanged,
                onSetProjectThumbnailer,
                onSetProjectSaver,
                onShowAlert,
                onShowCopySuccessAlert,
                onShowRemixSuccessAlert,
                onShowCreatingCopyAlert,
                onShowCreatingRemixAlert,
                onShowSaveSuccessAlert,
                onShowSavingAlert,
                onUpdatedProject,
                onUpdateProjectData,
                onUpdateProjectThumbnail,
                reduxProjectId,
                reduxProjectTitle,
                setAutoSaveTimeoutId: setAutoSaveTimeoutIdProp,
                shouldCountProjectChanges,
                /* eslint-enable no-unused-vars */
                ...componentProps
            } = this.props;
            return (
                <WrappedComponent
                    isCreating={isAnyCreatingNewState}
                    {...componentProps}
                />
            );
        }
    }

    ProjectSaverComponent.propTypes = {
        autoSaveIntervalSecs: PropTypes.number.isRequired,
        autoSaveTimeoutId: PropTypes.number,
        canCreateNew: PropTypes.bool,
        canSave: PropTypes.bool,
        isAnyCreatingNewState: PropTypes.bool,
        isCreatingCopy: PropTypes.bool,
        isCreatingNew: PropTypes.bool,
        isLoading: PropTypes.bool,
        isManualUpdating: PropTypes.bool,
        isRemixing: PropTypes.bool,
        isShared: PropTypes.bool,
        isShowingSaveable: PropTypes.bool,
        isShowingSaveableOnLeave: PropTypes.bool,
        isShowingWithId: PropTypes.bool,
        isShowingWithoutId: PropTypes.bool,
        isUpdating: PropTypes.bool,
        loadingState: PropTypes.oneOf(LoadingStates),
        locale: PropTypes.string.isRequired,
        onAutoUpdateProject: PropTypes.func,
        onCreateProject: PropTypes.func,
        onCreatedProject: PropTypes.func,
        onProjectError: PropTypes.func,
        onProjectTelemetryEvent: PropTypes.func,
        onRemixing: PropTypes.func,
        onSetProjectSaver: PropTypes.func.isRequired,
        onSetProjectThumbnailer: PropTypes.func.isRequired,
        onSetProjectUnchanged: PropTypes.func.isRequired,
        onShowAlert: PropTypes.func,
        onShowCopySuccessAlert: PropTypes.func,
        onShowCreatingCopyAlert: PropTypes.func,
        onShowCreatingRemixAlert: PropTypes.func,
        onShowRemixSuccessAlert: PropTypes.func,
        onShowSaveSuccessAlert: PropTypes.func,
        onShowSavingAlert: PropTypes.func,
        onUpdateProjectData: PropTypes.func.isRequired,
        onUpdateProjectThumbnail: PropTypes.func,
        onUpdatedProject: PropTypes.func,
        projectChanged: PropTypes.bool,
        reduxProjectId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
        reduxProjectTitle: PropTypes.string,
        setAutoSaveTimeoutId: PropTypes.func.isRequired,
        shouldCountProjectChanges: PropTypes.bool,
        vm: PropTypes.instanceOf(VM).isRequired
    };
    ProjectSaverComponent.defaultProps = {
        // 上游是 120 秒；教室里常常直接关浏览器或关机，间隔短一点少丢作品
        autoSaveIntervalSecs: 30,
        onRemixing: () => { },
        onSetProjectThumbnailer: () => { },
        onSetProjectSaver: () => { },
        onUpdateProjectData: saveProjectToServer
    };
    const mapStateToProps = state => {
        const loadingState = state.scratchGui.projectState.loadingState;
        const isShowingWithId = getIsShowingWithId(loadingState);
        const mode = state.scratchGui.mode || {};
        return {
            autoSaveIntervalSecs: configuredAutosaveInterval(),
            autoSaveTimeoutId: state.scratchGui.timeout.autoSaveTimeoutId,
            isAnyCreatingNewState: getIsAnyCreatingNewState(loadingState),
            isLoading: getIsLoading(loadingState),
            isCreatingCopy: getIsCreatingCopy(loadingState),
            isCreatingNew: getIsCreatingNew(loadingState),
            isRemixing: getIsRemixing(loadingState),
            // TODO 任务题下保存
            isShowingSaveable: isAutosaveEnabled(state) && isShowingWithId,
            // 后台关掉自动保存也照样在离开编辑器前保存
            isShowingSaveableOnLeave: isSaveAllowed(state) && isShowingWithId,
            isShowingWithId: isShowingWithId,
            isShowingWithoutId: getIsShowingWithoutId(loadingState),
            isUpdating: getIsUpdating(loadingState),
            isManualUpdating: getIsManualUpdating(loadingState),
            loadingState: loadingState,
            locale: state.locales.locale,
            projectChanged: state.scratchGui.projectChanged,
            reduxProjectId: state.scratchGui.projectState.projectId,
            reduxProjectTitle: state.scratchGui.projectTitle,
            // 同 vm-listener-hoc 的 shouldUpdateProjectChanged
            shouldCountProjectChanges: !mode.isFullScreen && !mode.isPlayerOnly,
            vm: state.scratchGui.vm,
            canCreateNew: !!state.session.session.user.username
            // canSave: state.session.session.user.username ? true:false
        };
    };
    const mapDispatchToProps = dispatch => ({
        onAutoUpdateProject: () => dispatch(autoUpdateProject()),
        onCreatedProject: (projectId, loadingState) => dispatch(doneCreatingProject(projectId, loadingState)),
        onCreateProject: () => dispatch(createProject()),
        onProjectError: error => dispatch(projectError(error)),
        onSetProjectUnchanged: () => dispatch(setProjectUnchanged()),
        onShowAlert: alertType => dispatch(showStandardAlert(alertType)),
        onShowCopySuccessAlert: () => showAlertWithTimeout(dispatch, 'createCopySuccess'),
        onShowRemixSuccessAlert: () => showAlertWithTimeout(dispatch, 'createRemixSuccess'),
        onShowCreatingCopyAlert: () => showAlertWithTimeout(dispatch, 'creatingCopy'),
        onShowCreatingRemixAlert: () => showAlertWithTimeout(dispatch, 'creatingRemix'),
        onShowSaveSuccessAlert: () => showAlertWithTimeout(dispatch, 'saveSuccess'),
        onShowSavingAlert: () => showAlertWithTimeout(dispatch, 'saving'),
        onUpdatedProject: loadingState => dispatch(doneUpdatingProject(loadingState)),
        setAutoSaveTimeoutId: id => dispatch(setAutoSaveTimeoutId(id))
    });
    // Allow incoming props to override redux-provided props. Used to mock in tests.
    const mergeProps = (stateProps, dispatchProps, ownProps) => Object.assign(
        {}, stateProps, dispatchProps, ownProps
    );
    return connect(
        mapStateToProps,
        mapDispatchToProps,
        mergeProps
    )(ProjectSaverComponent);
};

export {
    ProjectSaverHOC as default
};
